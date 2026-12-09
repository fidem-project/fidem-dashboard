"""The endpoint of agents: a fidem process connects, says hello, stays in the registry while it is connected and sends
its metrics.

The protocol is declared in `fidem.ext.dashboard.protocol`. A message the agent of this major version never sends
breaks the protocol, and the server closes the connection: the agent connects again with a delay.
"""

from asyncio import timeout
from collections.abc import MutableMapping
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from hmac import compare_digest
from logging import getLogger
from typing import Final

from fidem.ext.dashboard.protocol import (
    GET_MANIFEST,
    HELLO,
    METRICS,
    SUBPROTOCOL,
    HelloParams,
    Manifest,
    Metrics,
    Request,
    RequestId,
    Response,
)
from msgspec import ValidationError, convert
from starlette.websockets import WebSocket, WebSocketDisconnect

from fidem_dashboard.jsonrpc import (
    Message,
    ProtocolError,
    client_address,
    invalid_params,
    method_not_found,
    receive,
    request_of,
    send,
    serve_connection,
)
from fidem_dashboard.metrics import InvalidSnapshotError
from fidem_dashboard.registry import Instance, Registry

__all__ = [
    "AgentEndpoint",
    "AgentTimeouts",
]

_logger = getLogger(__name__)

_GET_MANIFEST_ID: Final = 1
_REPLACED_CODE: Final = 4000
_REPLACED_REASON: Final = "replaced by a new connection"


@dataclass(frozen=True, slots=True, kw_only=True)
class AgentTimeouts:
    hello: timedelta = timedelta(seconds=10)
    """How long the server waits for `hello` after the connection."""
    manifest: timedelta = timedelta(seconds=30)
    """How long the server waits for the manifest it asked for."""


def _invalid_hello(hello_id: RequestId | None, reason: str) -> ProtocolError:
    """The server answers `hello` with an error and closes the connection."""
    return ProtocolError(reason, reply=invalid_params(hello_id, reason))


class AgentEndpoint:
    """Serves the WebSocket connections of agents."""

    def __init__(self, *, token: str, registry: Registry, timeouts: AgentTimeouts) -> None:
        self._authorization: bytes = f"Bearer {token}".encode()
        self._registry: Registry = registry
        self._timeouts: AgentTimeouts = timeouts
        self._connections: MutableMapping[Instance, WebSocket] = {}
        """The connections of the instances in the registry: a new connection closes the one it replaces."""

    async def serve(self, websocket: WebSocket) -> None:
        if not self._authorized(websocket):
            _logger.warning("Rejected the token of the agent from %s", client_address(websocket))
            # Closing before the handshake rejects it with HTTP 403.
            await websocket.close()
            return
        if SUBPROTOCOL in websocket.scope["subprotocols"]:
            await websocket.accept(subprotocol=SUBPROTOCOL)
        else:
            # The agent closes the connection itself and does not connect again until its process restarts.
            _logger.warning(
                "The agent from %s offered subprotocols %s instead of %s",
                client_address(websocket),
                websocket.scope["subprotocols"],
                SUBPROTOCOL,
            )
            await websocket.accept()
        connection = _AgentConnection(websocket, self._registry, self._connections, self._timeouts)
        await serve_connection(websocket, peer="agent", connection=connection.serve())

    def _authorized(self, websocket: WebSocket) -> bool:
        # Bytes, because `compare_digest` refuses strings with non-ASCII characters.
        authorization = websocket.headers.get("authorization", "").encode()
        return compare_digest(authorization, self._authorization)


class _AgentConnection:
    def __init__(
        self,
        websocket: WebSocket,
        registry: Registry,
        connections: MutableMapping[Instance, WebSocket],
        timeouts: AgentTimeouts,
    ) -> None:
        self._websocket: WebSocket = websocket
        self._registry: Registry = registry
        self._connections: MutableMapping[Instance, WebSocket] = connections
        self._timeouts: AgentTimeouts = timeouts

    async def serve(self) -> None:
        hello_id, hello = await self._receive_hello()
        manifest = self._registry.manifest(hello["manifest_hash"])
        known = manifest is not None
        if manifest is None:
            manifest = await self._get_manifest(hello_id)
        instance = _instance(hello)
        # No await between the addition and taking the replaced connection, so it cannot leave in between.
        replaced = self._registry.add(instance, manifest)
        replaced_websocket = None if replaced is None else self._connections[replaced]
        self._connections[instance] = self._websocket
        try:
            await send(self._websocket, Response(jsonrpc="2.0", id=hello_id, result=None))
            _logger.info(
                "Connected instance %s: %s %s, role %s, manifest %s (%s)",
                instance.id,
                instance.application,
                instance.version,
                instance.role,
                instance.manifest_hash,
                "known" if known else "new",
            )
            if replaced_websocket is not None:
                await _close_replaced(instance.id, replaced_websocket)
            while True:
                message = await receive(self._websocket)
                if message.get("method") == METRICS:
                    self._add_metrics(instance, message.get("params"))
                else:
                    await self._answer(message)
        except WebSocketDisconnect as disconnect:
            _logger.info("Disconnected instance %s with code %s", instance.id, disconnect.code)
        finally:
            # Before the connection closes on a protocol error: a closing connection must not stay in the registry.
            self._registry.remove(instance)
            del self._connections[instance]

    async def _receive_hello(self) -> tuple[RequestId, HelloParams]:
        try:
            async with timeout(self._timeouts.hello.total_seconds()):
                message = await receive(self._websocket)
        except TimeoutError:
            raise _invalid_hello(None, f"no hello in {self._timeouts.hello.total_seconds()} s") from None
        match message:
            case {"id": int() | str() as hello_id, "method": method} if method == HELLO:
                pass
            case _:
                raise ProtocolError(f"the first message is not a {HELLO} request")
        try:
            return hello_id, convert(message.get("params"), HelloParams)
        except ValidationError as error:
            raise _invalid_hello(hello_id, f"{HELLO}: {error}") from None

    async def _get_manifest(self, hello_id: RequestId) -> Manifest:
        await send(self._websocket, Request[None](jsonrpc="2.0", id=_GET_MANIFEST_ID, method=GET_MANIFEST))
        try:
            async with timeout(self._timeouts.manifest.total_seconds()):
                result = await self._receive_manifest(hello_id)
        except TimeoutError:
            raise _invalid_hello(hello_id, f"no manifest in {self._timeouts.manifest.total_seconds()} s") from None
        try:
            return convert(result, Manifest)
        except ValidationError as error:
            raise _invalid_hello(hello_id, f"manifest: {error}") from None

    async def _receive_manifest(self, hello_id: RequestId) -> object:
        """Answers other messages of the agent until the result of `get_manifest` comes."""
        while True:
            message = await receive(self._websocket)
            match message:
                case {"id": request_id, "result": result} if request_id == _GET_MANIFEST_ID:
                    return result
                case {"id": request_id, "error": error} if request_id == _GET_MANIFEST_ID:
                    raise _invalid_hello(hello_id, f"{GET_MANIFEST} failed: {error}")
                case {"method": method} if method == METRICS:
                    raise ProtocolError(f"{METRICS} before the answer to {HELLO}")
                case _:
                    await self._answer(message)

    def _add_metrics(self, instance: Instance, params: object) -> None:
        try:
            metrics = convert(params, Metrics)
            self._registry.add_metrics(instance, metrics, received_at=datetime.now(UTC))
        except (ValidationError, InvalidSnapshotError) as error:
            raise ProtocolError(f"{METRICS}: {error}") from None

    async def _answer(self, message: Message) -> None:
        if message.get("method") == HELLO:
            raise ProtocolError(f"a repeated {HELLO}")
        request = request_of(message)
        if request is not None:
            request_id, _ = request
            await send(self._websocket, method_not_found(request_id))


def _instance(hello: HelloParams) -> Instance:
    return Instance(
        id=hello["instance"],
        application=hello["application"],
        version=hello["version"],
        role=hello["role"],
        manifest_hash=hello["manifest_hash"],
        connected_at=datetime.now(UTC),
    )


async def _close_replaced(instance_id: str, websocket: WebSocket) -> None:
    _logger.info("Replaced the connection of instance %s", instance_id)
    # The old connection may have broken before the server noticed it, then it is closed already.
    with suppress(WebSocketDisconnect):
        await websocket.close(_REPLACED_CODE, _REPLACED_REASON)
