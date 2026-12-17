"""The requests of a fake frontend and the answers it expects."""

from typing import Any

from websockets.asyncio.client import ClientConnection

from tests.agents import receive, send


async def request(client: ClientConnection, method: str, params: object = None, *, request_id: int = 1) -> None:
    message: dict[str, object] = {"jsonrpc": "2.0", "id": request_id, "method": method}
    if params is not None:
        message["params"] = params
    await send(client, message)


async def call(client: ClientConnection, method: str, params: object = None, *, request_id: int = 1) -> Any:
    """Sends a request and returns the next message, which is its answer when no notification comes in between."""
    await request(client, method, params, request_id=request_id)
    return await receive(client)


def result(value: object, *, request_id: int = 1) -> object:
    return {"jsonrpc": "2.0", "id": request_id, "result": value}


def error(code: int, message: str, *, request_id: int = 1) -> object:
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


def operation_topic(instance: str, connected_at: str, operation_id: int = 1) -> object:
    """The params of a subscription to an operation."""
    return {"topic": {"kind": "operation", "instance": instance, "connected_at": connected_at, "id": operation_id}}
