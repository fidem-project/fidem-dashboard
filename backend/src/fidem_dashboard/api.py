"""The endpoint of the frontend: snapshots of the registry and manifests.

The protocol is declared in `fidem_dashboard.protocol`. The reverse proxy authorizes the user by a cookie, and the
server only checks that the page of the dashboard opened the connection: otherwise another site could open it on
behalf of the user.
"""

from asyncio import Event, Lock, create_task, wait
from contextlib import suppress
from logging import getLogger

from fidem.ext.dashboard.protocol import ErrorResponse, RequestId, Response
from msgspec import ValidationError, convert
from starlette.websockets import WebSocket, WebSocketDisconnect

from fidem_dashboard import protocol
from fidem_dashboard.jsonrpc import (
    Message,
    client_address,
    error_response,
    invalid_params,
    method_not_found,
    receive,
    request_of,
    send,
    serve_connection,
)
from fidem_dashboard.registry import Registry

__all__ = [
    "ApiEndpoint",
]

_logger = getLogger(__name__)


class ApiEndpoint:
    """Serves the WebSocket connections of the frontend."""

    def __init__(self, *, registry: Registry) -> None:
        self._registry: Registry = registry

    async def serve(self, websocket: WebSocket) -> None:
        if not _opened_by_dashboard(websocket):
            _logger.warning(
                "Rejected the frontend from %s: Origin %s does not match Host %s",
                client_address(websocket),
                websocket.headers.get("origin"),
                websocket.headers.get("host"),
            )
            # Closing before the handshake rejects it with HTTP 403.
            await websocket.close()
            return
        await websocket.accept()
        _logger.info("Connected the frontend from %s", client_address(websocket))
        connection = _FrontendConnection(websocket, self._registry)
        await serve_connection(websocket, peer="frontend", connection=connection.serve())


def _opened_by_dashboard(websocket: WebSocket) -> bool:
    """Whether the host and the port of `Origin` are the ones of `Host`.

    The scheme is not compared: TLS ends at the proxy. A browser omits the default port in both headers. A client
    without `Origin` is not a browser and has no cookie of the user. `Origin: null` has no host and does not match.
    """
    origin = websocket.headers.get("origin")
    if origin is None:
        return True
    _, separator, origin_host = origin.partition("://")
    host = websocket.headers.get("host", "")
    return bool(separator) and origin_host.casefold() == host.casefold()


class _FrontendConnection:
    """Answers the requests of the frontend and sends it snapshots of the registry it has subscribed to.

    The loop of requests and the task of snapshots send through one lock, so their messages do not interleave.
    """

    def __init__(self, websocket: WebSocket, registry: Registry) -> None:
        self._websocket: WebSocket = websocket
        self._registry: Registry = registry
        self._sending: Lock = Lock()
        self._snapshot: protocol.Registry | None = None
        """The snapshot to send next: a newer one replaces it, so a slow frontend skips snapshots in between."""
        self._snapshot_changed: Event = Event()

    async def serve(self) -> None:
        sender = create_task(self._send_snapshots(), name="send snapshots to the frontend")
        try:
            while True:
                await self._answer(await receive(self._websocket))
        except WebSocketDisconnect as disconnect:
            _logger.info(
                "Disconnected the frontend from %s with code %s",
                client_address(self._websocket),
                disconnect.code,
            )
        finally:
            # Before the connection closes on a protocol error: nothing is sent to a closed connection.
            self._registry.unsubscribe(self._keep_snapshot)
            sender.cancel()
            await wait([sender])

    async def _answer(self, message: Message) -> None:
        request = request_of(message)
        if request is None:
            return
        request_id, method = request
        try:
            await self._call(request_id, method, message.get("params"))
        except ValidationError as error:
            await self._send(invalid_params(request_id, str(error)))

    async def _call(self, request_id: RequestId, method: str, params: object) -> None:
        """Answers the request, raises `ValidationError` on invalid params."""
        match method:
            case protocol.SUBSCRIBE:
                await self._subscribe(request_id, params)
            case protocol.UNSUBSCRIBE:
                await self._unsubscribe(request_id, params)
            case protocol.GET_MANIFEST:
                await self._get_manifest(request_id, params)
            case _:
                await self._send(method_not_found(request_id))

    async def _subscribe(self, request_id: RequestId, params: object) -> None:
        # Checks the topic: the registry is the only one so far.
        convert(params, protocol.SubscribeParams)
        await self._reply(request_id, None)
        # The snapshot is taken after the result, so it does not miss a change made while the result was sent.
        self._registry.subscribe(self._keep_snapshot)
        self._keep_snapshot(self._registry.snapshot())

    async def _unsubscribe(self, request_id: RequestId, params: object) -> None:
        convert(params, protocol.SubscribeParams)
        self._registry.unsubscribe(self._keep_snapshot)
        self._snapshot = None
        await self._reply(request_id, None)

    async def _get_manifest(self, request_id: RequestId, params: object) -> None:
        manifest_hash = convert(params, protocol.GetManifestParams)["hash"]
        manifest = self._registry.manifest(manifest_hash)
        if manifest is None:
            await self._send(error_response(request_id, protocol.MANIFEST_NOT_FOUND, "Manifest not found"))
        else:
            await self._reply(request_id, manifest)

    def _keep_snapshot(self, snapshot: protocol.Registry) -> None:
        self._snapshot = snapshot
        self._snapshot_changed.set()

    async def _send_snapshots(self) -> None:
        # A broken connection fails the send, and the loop of requests receives the disconnect.
        with suppress(WebSocketDisconnect):
            while True:
                await self._snapshot_changed.wait()
                self._snapshot_changed.clear()
                async with self._sending:
                    # Taken under the lock, so a snapshot dropped by `unsubscribe` is not sent after its result.
                    snapshot = self._snapshot
                    self._snapshot = None
                    if snapshot is not None:
                        notification = protocol.Notification(jsonrpc="2.0", method=protocol.REGISTRY, params=snapshot)
                        await send(self._websocket, notification)

    async def _reply(self, request_id: RequestId, result: object) -> None:
        await self._send(Response(jsonrpc="2.0", id=request_id, result=result))

    async def _send(self, message: Response[object] | ErrorResponse) -> None:
        async with self._sending:
            await send(self._websocket, message)
