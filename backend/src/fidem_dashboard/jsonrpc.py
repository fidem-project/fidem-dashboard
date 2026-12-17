"""JSON-RPC 2.0 over WebSocket, the same for agents and the frontend.

A message the peer of this version never sends breaks the protocol, and the server closes the connection with code
1002 instead of answering with an error.
"""

from collections.abc import Awaitable, Mapping
from contextlib import suppress
from logging import getLogger
from typing import Any, Final

from fidem.ext.dashboard.protocol import INVALID_PARAMS, METHOD_NOT_FOUND, ErrorObject, ErrorResponse, RequestId
from msgspec import DecodeError, ValidationError, convert
from msgspec.json import decode, encode
from starlette.status import WS_1002_PROTOCOL_ERROR
from starlette.websockets import WebSocket, WebSocketDisconnect

__all__ = [
    "ConnectionEndedError",
    "JsonRpcError",
    "Message",
    "ProtocolError",
    "client_address",
    "error_response",
    "invalid_params",
    "method_not_found",
    "parse",
    "receive",
    "request_of",
    "send",
    "serve_connection",
]

_logger = getLogger(__name__)

type Message = Mapping[str, Any]
"""A JSON-RPC message of the peer: a JSON object with `"jsonrpc": "2.0"`, its other fields are not checked yet."""


class ProtocolError(Exception):
    """The peer broke the protocol, the server closes the connection."""

    def __init__(self, reason: str, *, reply: ErrorResponse | None = None) -> None:
        super().__init__(reason)
        self.reply: Final = reply
        """The error the server sends to the peer before it closes the connection."""


class JsonRpcError(Exception):
    """An error object of JSON-RPC: the answer of the agent to a request of the server, or the answer of the server."""

    def __init__(self, code: int, message: str, data: object = None) -> None:
        super().__init__(f"{code} {message}")
        self.code: Final = code
        self.message: Final = message
        self.data: Final = data


class ConnectionEndedError(Exception):
    """The connection of the agent has ended before its answer."""


async def serve_connection(websocket: WebSocket, *, peer: str, connection: Awaitable[None]) -> None:
    """Serves the accepted connection until it ends: on a protocol error closes it with code 1002.

    `peer` names who is connected in the log, such as `agent`.
    """
    try:
        await connection
    except WebSocketDisconnect:
        pass
    except ProtocolError as error:
        _logger.warning("Closing the connection of the %s from %s: %s", peer, client_address(websocket), error)
        with suppress(WebSocketDisconnect):
            if error.reply is not None:
                await send(websocket, error.reply)
            await websocket.close(WS_1002_PROTOCOL_ERROR)


async def receive(websocket: WebSocket) -> Message:
    match await websocket.receive():
        case {"type": "websocket.disconnect", "code": int(code)}:
            raise WebSocketDisconnect(code)
        case {"text": str() as data} | {"bytes": bytes() as data}:
            pass
        case unexpected:
            raise AssertionError(f"unexpected ASGI message: {unexpected!r}")
    try:
        message = decode(data)
    except DecodeError:
        raise ProtocolError("a message is not JSON") from None
    match message:
        case {"jsonrpc": "2.0"}:
            return message
        case _:
            raise ProtocolError("a message is not a JSON-RPC 2.0 object")


async def send(websocket: WebSocket, message: Mapping[str, object]) -> None:
    await websocket.send_text(encode(message).decode())


def request_of(message: Message) -> tuple[RequestId, str] | None:
    """The id and the method of a request, `None` for a notification: a peer of a newer minor version may send one."""
    match message:
        case {"id": int() | str() as request_id, "method": str(method)}:
            return request_id, method
        case {"method": str()}:
            return None
        case _:
            raise ProtocolError("a message that is neither a request nor a notification")


def parse[T](method: str, value: object, model: type[T]) -> T:
    """A part of a message of the agent, one that does not fit breaks the protocol."""
    try:
        return convert(value, model)
    except ValidationError as error:
        raise ProtocolError(f"{method}: {error}") from None


def error_response(request_id: RequestId | None, code: int, message: str, data: object = None) -> ErrorResponse:
    error = ErrorObject(code=code, message=message)
    if data is not None:
        error["data"] = data
    return ErrorResponse(jsonrpc="2.0", id=request_id, error=error)


def method_not_found(request_id: RequestId) -> ErrorResponse:
    return error_response(request_id, METHOD_NOT_FOUND, "Method not found")


def invalid_params(request_id: RequestId | None, reason: str) -> ErrorResponse:
    return error_response(request_id, INVALID_PARAMS, f"Invalid params: {reason}")


def client_address(websocket: WebSocket) -> str:
    client = websocket.client
    return "an unknown address" if client is None else f"{client.host}:{client.port}"
