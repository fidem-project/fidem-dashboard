"""The endpoint of agents: a fidem process connects, says hello and stays in the registry while it is connected.

The protocol is declared in `fidem.ext.dashboard.protocol`. A message the agent of this major version never sends
breaks the protocol, and the server closes the connection: the agent connects again with a delay.
"""

from asyncio import timeout
from collections.abc import Mapping, MutableMapping
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from hmac import compare_digest
from logging import getLogger
from typing import Any, Final

from fidem.ext.dashboard.protocol import (
    GET_MANIFEST,
    HELLO,
    INVALID_PARAMS,
    METHOD_NOT_FOUND,
    SUBPROTOCOL,
    ErrorResponse,
    HelloParams,
    Manifest,
    Request,
    RequestId,
    Response,
)
from msgspec import DecodeError, ValidationError, convert
from msgspec.json import decode, encode
from starlette.status import WS_1002_PROTOCOL_ERROR
from starlette.websockets import WebSocket, WebSocketDisconnect

from fidem_dashboard.registry import Instance, Registry

__all__ = [
    "AgentEndpoint",
    "AgentTimeouts",
]

_logger = getLogger(__name__)

_GET_MANIFEST_ID: Final = 1
_REPLACED_CODE: Final = 4000
_REPLACED_REASON: Final = "replaced by a new connection"

type _Message = Mapping[str, Any]
"""A JSON-RPC message of the agent: a JSON object with `"jsonrpc": "2.0"`, its other fields are not checked yet."""


@dataclass(frozen=True, slots=True, kw_only=True)
class AgentTimeouts:
    hello: timedelta = timedelta(seconds=10)
    """How long the server waits for `hello` after the connection."""
    manifest: timedelta = timedelta(seconds=30)
    """How long the server waits for the manifest it asked for."""


class _ProtocolError(Exception):
    """The agent broke the protocol, the server closes the connection."""

    def __init__(self, reason: str, *, reply: ErrorResponse | None = None) -> None:
        super().__init__(reason)
        self.reply: Final = reply
        """The error the server sends to the agent before it closes the connection."""


def _invalid_hello(hello_id: RequestId | None, reason: str) -> _ProtocolError:
    """The server answers `hello` with an error and closes the connection."""
    return _ProtocolError(reason, reply=_error(hello_id, INVALID_PARAMS, f"Invalid params: {reason}"))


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
            _logger.warning("Rejected the token of the agent from %s", _address(websocket))
            # Closing before the handshake rejects it with HTTP 403.
            await websocket.close()
            return
        if SUBPROTOCOL in websocket.scope["subprotocols"]:
            await websocket.accept(subprotocol=SUBPROTOCOL)
        else:
            # The agent closes the connection itself and does not connect again until its process restarts.
            _logger.warning(
                "The agent from %s offered subprotocols %s instead of %s",
                _address(websocket),
                websocket.scope["subprotocols"],
                SUBPROTOCOL,
            )
            await websocket.accept()
        await _AgentConnection(websocket, self._registry, self._connections, self._timeouts).serve()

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
        try:
            await self._serve()
        except WebSocketDisconnect:
            pass
        except _ProtocolError as error:
            _logger.warning("Closing the connection of the agent from %s: %s", _address(self._websocket), error)
            with suppress(WebSocketDisconnect):
                if error.reply is not None:
                    await self._send(error.reply)
                await self._websocket.close(WS_1002_PROTOCOL_ERROR)

    async def _serve(self) -> None:
        hello_id, hello = await self._receive_hello()
        known = self._registry.has_manifest(hello["manifest_hash"])
        manifest = None if known else await self._get_manifest(hello_id)
        instance = _instance(hello)
        # No await between the check of the manifest and the addition, so the manifest cannot leave in between, and
        # the replaced connection cannot leave before the server takes it.
        replaced = self._registry.add(instance, manifest)
        replaced_websocket = None if replaced is None else self._connections[replaced]
        self._connections[instance] = self._websocket
        try:
            await self._send(Response(jsonrpc="2.0", id=hello_id, result=None))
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
                await self._answer(await self._receive())
        except WebSocketDisconnect as disconnect:
            _logger.info("Disconnected instance %s with code %s", instance.id, disconnect.code)
        finally:
            # Before the connection closes on a protocol error: a closing connection must not stay in the registry.
            self._registry.remove(instance)
            del self._connections[instance]

    async def _receive_hello(self) -> tuple[RequestId, HelloParams]:
        try:
            async with timeout(self._timeouts.hello.total_seconds()):
                message = await self._receive()
        except TimeoutError:
            raise _invalid_hello(None, f"no hello in {self._timeouts.hello.total_seconds()} s") from None
        match message:
            case {"id": int() | str() as hello_id, "method": method} if method == HELLO:
                pass
            case _:
                raise _ProtocolError(f"the first message is not a {HELLO} request")
        try:
            return hello_id, convert(message.get("params"), HelloParams)
        except ValidationError as error:
            raise _invalid_hello(hello_id, f"{HELLO}: {error}") from None

    async def _get_manifest(self, hello_id: RequestId) -> Manifest:
        await self._send(Request[None](jsonrpc="2.0", id=_GET_MANIFEST_ID, method=GET_MANIFEST))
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
            message = await self._receive()
            match message:
                case {"id": request_id, "result": result} if request_id == _GET_MANIFEST_ID:
                    return result
                case {"id": request_id, "error": error} if request_id == _GET_MANIFEST_ID:
                    raise _invalid_hello(hello_id, f"{GET_MANIFEST} failed: {error}")
                case _:
                    await self._answer(message)

    async def _answer(self, message: _Message) -> None:
        match message:
            case {"method": method} if method == HELLO:
                raise _ProtocolError(f"a repeated {HELLO}")
            case {"id": int() | str() as request_id, "method": str()}:
                await self._send(_error(request_id, METHOD_NOT_FOUND, "Method not found"))
            case {"method": str()}:
                # A notification of a newer minor version of the agent.
                pass
            case _:
                raise _ProtocolError("a message that is neither a request nor a notification")

    async def _receive(self) -> _Message:
        match await self._websocket.receive():
            case {"type": "websocket.disconnect", "code": int(code)}:
                raise WebSocketDisconnect(code)
            case {"text": str() as data} | {"bytes": bytes() as data}:
                pass
            case unexpected:
                raise AssertionError(f"unexpected ASGI message: {unexpected!r}")
        try:
            message = decode(data)
        except DecodeError:
            raise _ProtocolError("a message is not JSON") from None
        match message:
            case {"jsonrpc": "2.0"}:
                return message
            case _:
                raise _ProtocolError("a message is not a JSON-RPC 2.0 object")

    async def _send(self, message: Request[None] | Response[None] | ErrorResponse) -> None:
        await self._websocket.send_text(encode(message).decode())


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


def _address(websocket: WebSocket) -> str:
    client = websocket.client
    return "an unknown address" if client is None else f"{client.host}:{client.port}"


def _error(request_id: RequestId | None, code: int, message: str) -> ErrorResponse:
    return ErrorResponse(jsonrpc="2.0", id=request_id, error={"code": code, "message": message})
