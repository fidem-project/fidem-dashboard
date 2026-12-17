"""The endpoint of agents: a fidem process connects, says hello, stays in the registry while it is connected and sends
its metrics, and the server subscribes to its feed of operations and runs commands and queries on it.

The protocol is declared in `fidem.ext.dashboard.protocol`. A message the agent of this major version never sends
breaks the protocol, and the server closes the connection: the agent connects again with a delay.
"""

from asyncio import Lock, Task, create_task, timeout
from collections.abc import Iterator, Mapping, MutableMapping, MutableSet
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from hmac import compare_digest
from itertools import count
from logging import getLogger
from typing import Final, override

from fidem.ext.dashboard.protocol import (
    GET_MANIFEST,
    HELLO,
    INVALID_PARAMS,
    METRICS,
    OPERATION,
    OPERATIONS,
    SUBPROTOCOL,
    ErrorObject,
    ExecuteParams,
    HelloParams,
    Manifest,
    Metrics,
    Operation,
    Operations,
    Request,
    RequestId,
    Response,
    SubscriptionParams,
)
from msgspec import ValidationError, convert
from msgspec.json import encode
from starlette.websockets import WebSocket, WebSocketDisconnect

from fidem_dashboard.execution import Executor
from fidem_dashboard.jsonrpc import (
    ConnectionEndedError,
    JsonRpcError,
    Message,
    ProtocolError,
    client_address,
    invalid_params,
    method_not_found,
    parse,
    receive,
    request_of,
    send,
    serve_connection,
)
from fidem_dashboard.metrics import InvalidSnapshotError
from fidem_dashboard.operations import AgentLink, OnAnswer, OperationsHub
from fidem_dashboard.registry import Instance, Registry

__all__ = [
    "AgentEndpoint",
    "AgentTimeouts",
]

_logger = getLogger(__name__)

_REPLACED_CODE: Final = 4000
_REPLACED_REASON: Final = "replaced by a new connection"

_MAX_REQUEST_SIZE: Final = 1024 * 1024
"""The longest message an agent takes, in bytes, the default of `websockets`: a longer one makes the agent close the
connection, and its metrics and subscriptions would stop with it."""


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

    def __init__(
        self,
        *,
        token: str,
        registry: Registry,
        operations: OperationsHub,
        executor: Executor,
        timeouts: AgentTimeouts,
    ) -> None:
        self._authorization: bytes = f"Bearer {token}".encode()
        self._registry: Registry = registry
        self._operations: OperationsHub = operations
        self._executor: Executor = executor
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
        connection = _AgentConnection(
            websocket,
            registry=self._registry,
            operations=self._operations,
            executor=self._executor,
            connections=self._connections,
            timeouts=self._timeouts,
        )
        await serve_connection(websocket, peer="agent", connection=connection.serve())

    def _authorized(self, websocket: WebSocket) -> bool:
        # Bytes, because `compare_digest` refuses strings with non-ASCII characters.
        authorization = websocket.headers.get("authorization", "").encode()
        return compare_digest(authorization, self._authorization)


class _AgentConnection(AgentLink):
    """One connection of an agent: the server answers its messages and sends it requests of its own.

    The loop of the messages and the requests of the server send through one lock, so their messages do not
    interleave. A request waits for its answer until the connection ends, so a late answer is still an answer to a
    known request. The loop hands an answer over before it takes the next message, in the order the agent sent them.
    """

    def __init__(
        self,
        websocket: WebSocket,
        *,
        registry: Registry,
        operations: OperationsHub,
        executor: Executor,
        connections: MutableMapping[Instance, WebSocket],
        timeouts: AgentTimeouts,
    ) -> None:
        self._websocket: WebSocket = websocket
        self._registry: Registry = registry
        self._operations: OperationsHub = operations
        self._executor: Executor = executor
        self._connections: MutableMapping[Instance, WebSocket] = connections
        self._timeouts: AgentTimeouts = timeouts
        self._sending: Lock = Lock()
        self._request_ids: Iterator[int] = count(1)
        self._requests: MutableMapping[RequestId, OnAnswer] = {}
        """The requests of the server waiting for their answers, by id."""
        self._sending_requests: MutableSet[Task[None]] = set()
        self._closed: bool = False

    async def serve(self) -> None:
        hello_id, hello = await self._receive_hello()
        manifest = self._registry.manifest(hello["manifest_hash"])
        known = manifest is not None
        if manifest is None:
            manifest = await self._get_manifest(hello_id)
        instance = _instance(hello)
        # No await between the addition and taking the replaced connection, so it cannot leave in between. The
        # requests of the server, such as the subscription to the list of operations, wait for the lock, and the
        # answer to hello takes it first.
        replaced = self._registry.add(instance, manifest)
        replaced_websocket = None if replaced is None else self._connections[replaced]
        self._connections[instance] = self._websocket
        self._operations.connect(instance, self)
        self._executor.connect(instance, self)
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
                await self._take(instance, await receive(self._websocket))
        except WebSocketDisconnect as disconnect:
            _logger.info("Disconnected instance %s with code %s", instance.id, disconnect.code)
        finally:
            # Before the connection closes on a protocol error: a closing connection must not stay in the registry.
            self._registry.remove(instance)
            self._operations.disconnect(instance)
            self._executor.disconnect(instance)
            del self._connections[instance]
            self._closed = True
            for on_answer in self._requests.values():
                on_answer(ConnectionEndedError())

    @override
    def request(self, method: str, params: SubscriptionParams | ExecuteParams, on_answer: OnAnswer) -> None:
        request = Request(jsonrpc="2.0", id=next(self._request_ids), method=method, params=params)
        size = len(encode(request))
        if size > _MAX_REQUEST_SIZE:
            raise JsonRpcError(
                INVALID_PARAMS,
                f"Invalid params: the request is {size} bytes, longer than {_MAX_REQUEST_SIZE}",
            )
        self._requests[request["id"]] = on_answer
        sending = create_task(self._send_request(request), name=f"send {method} to the agent")
        self._sending_requests.add(sending)
        sending.add_done_callback(self._sending_requests.discard)

    async def _send_request(self, request: Request[SubscriptionParams | ExecuteParams]) -> None:
        async with self._sending:
            if self._closed:
                return
            # A broken connection ends the loop of the messages, and the hub learns it from there.
            with suppress(WebSocketDisconnect):
                await send(self._websocket, request)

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
        manifest_id = next(self._request_ids)
        await self._send(Request[None](jsonrpc="2.0", id=manifest_id, method=GET_MANIFEST))
        try:
            async with timeout(self._timeouts.manifest.total_seconds()):
                result = await self._receive_manifest(hello_id, manifest_id)
        except TimeoutError:
            raise _invalid_hello(hello_id, f"no manifest in {self._timeouts.manifest.total_seconds()} s") from None
        try:
            return convert(result, Manifest)
        except ValidationError as error:
            raise _invalid_hello(hello_id, f"manifest: {error}") from None

    async def _receive_manifest(self, hello_id: RequestId, manifest_id: int) -> object:
        """Answers other messages of the agent until the result of `get_manifest` comes."""
        while True:
            message = await receive(self._websocket)
            match message:
                case {"id": request_id, "result": result} if request_id == manifest_id:
                    return result
                case {"id": request_id, "error": error} if request_id == manifest_id:
                    raise _invalid_hello(hello_id, f"{GET_MANIFEST} failed: {error}")
                case {"method": method} if method == METRICS:
                    raise ProtocolError(f"{METRICS} before the answer to {HELLO}")
                case _:
                    await self._answer(message)

    async def _take(self, instance: Instance, message: Message) -> None:
        """Takes a message of the agent after the answer to hello."""
        match message:
            case {"method": method} if method == METRICS:
                self._add_metrics(instance, message.get("params"))
            case {"method": method} if method == OPERATIONS:
                operations = parse(OPERATIONS, message.get("params"), Operations)
                self._operations.add_operations(instance, operations)
            case {"method": method} if method == OPERATION:
                self._operations.add_operation(instance, parse(OPERATION, message.get("params"), Operation))
            case {"id": int() | str() as request_id, "result": result}:
                self._answered(request_id, result)
            case {"id": int() | str() as request_id, "error": error_params}:
                error = parse("error", error_params, ErrorObject)
                self._answered(request_id, JsonRpcError(error["code"], error["message"], error.get("data")))
            case _:
                await self._answer(message)

    def _add_metrics(self, instance: Instance, params: object) -> None:
        try:
            self._registry.add_metrics(instance, parse(METRICS, params, Metrics), received_at=datetime.now(UTC))
        except InvalidSnapshotError as error:
            raise ProtocolError(f"{METRICS}: {error}") from None

    def _answered(self, request_id: RequestId, answer: object) -> None:
        on_answer = self._requests.get(request_id)
        if on_answer is None:
            raise ProtocolError(f"an answer with the unknown id {request_id!r}")
        on_answer(answer)
        # An answer that breaks the protocol leaves the request to the end of the connection.
        del self._requests[request_id]

    async def _answer(self, message: Message) -> None:
        if message.get("method") == HELLO:
            raise ProtocolError(f"a repeated {HELLO}")
        request = request_of(message)
        if request is not None:
            request_id, _ = request
            await self._send(method_not_found(request_id))

    async def _send(self, message: Mapping[str, object]) -> None:
        async with self._sending:
            await send(self._websocket, message)


def _instance(hello: HelloParams) -> Instance:
    return Instance(
        id=hello["instance"],
        application=hello["application"],
        version=hello["version"],
        role=hello["role"],
        manifest_hash=hello["manifest_hash"],
        allow_execute=hello.get("allow_execute", False),
        connected_at=datetime.now(UTC),
    )


async def _close_replaced(instance_id: str, websocket: WebSocket) -> None:
    _logger.info("Replaced the connection of instance %s", instance_id)
    # The old connection may have broken before the server noticed it, then it is closed already.
    with suppress(WebSocketDisconnect):
        await websocket.close(_REPLACED_CODE, _REPLACED_REASON)
