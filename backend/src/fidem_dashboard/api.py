"""The endpoint of the frontend: snapshots of the registry, manifests, metrics and operations of instances, and the
execution of commands and queries on them.

The protocol is declared in `fidem_dashboard.protocol`. The reverse proxy authorizes the user by a cookie, and the
server only checks that the page of the dashboard opened the connection: otherwise another site could open it on
behalf of the user.
"""

from asyncio import Event, Lock, Task, create_task, wait
from collections.abc import Awaitable, Callable, MutableMapping, MutableSet
from contextlib import suppress
from functools import partial
from logging import getLogger

from fidem.ext.dashboard.protocol import ErrorResponse, RequestId, Response
from msgspec import ValidationError, convert
from starlette.websockets import WebSocket, WebSocketDisconnect

from fidem_dashboard import protocol
from fidem_dashboard.execution import Executor
from fidem_dashboard.jsonrpc import (
    JsonRpcError,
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
from fidem_dashboard.metrics import merge
from fidem_dashboard.operations import OperationsHub, merge_operation, merge_operations
from fidem_dashboard.registry import Registry

__all__ = [
    "ApiEndpoint",
]

_logger = getLogger(__name__)

type _Params = protocol.Registry | protocol.InstanceMetrics | protocol.InstanceOperations | protocol.InstanceOperation
"""The params of a notification of a topic."""
type _Request = Callable[[], Awaitable[None]]


class ApiEndpoint:
    """Serves the WebSocket connections of the frontend."""

    def __init__(self, *, registry: Registry, operations: OperationsHub, executor: Executor) -> None:
        self._registry: Registry = registry
        self._operations: OperationsHub = operations
        self._executor: Executor = executor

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
        connection = _FrontendConnection(
            websocket,
            registry=self._registry,
            operations=self._operations,
            executor=self._executor,
        )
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
    """Answers the requests of the frontend and sends it the notifications of the topics it has subscribed to.

    The loop of requests and the task of notifications send through one lock, so their messages do not interleave.
    A subscription to an operation waits for the agent in a task of its own, so other requests do not wait for it,
    and the next requests of its topic go after it. Each execution waits for the agent in a task of its own too.
    """

    def __init__(
        self,
        websocket: WebSocket,
        *,
        registry: Registry,
        operations: OperationsHub,
        executor: Executor,
    ) -> None:
        self._websocket: WebSocket = websocket
        self._registry: Registry = registry
        self._operations: OperationsHub = operations
        self._executor: Executor = executor
        self._sending: Lock = Lock()
        self._topics: set[protocol.Topic] = set()
        self._pending: dict[protocol.Topic, _Params] = {}
        """The notification of each topic to send next. A slow frontend gets one per topic: a new snapshot of the
        registry replaces the waiting one, and a new notification of metrics or operations merges into it, because it
        is partial."""
        self._pending_changed: Event = Event()
        self._topic_requests: MutableMapping[protocol.Topic, Task[None]] = {}
        """The last request of each topic that runs in a task: the next request of the topic goes after it."""
        self._tasks: MutableSet[Task[None]] = set()
        """All the requests that run in tasks."""

    async def serve(self) -> None:
        sender = create_task(self._send_notifications(), name="send notifications to the frontend")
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
            # Before the connection closes on a protocol error: nothing is sent to a closed connection. The requests
            # stop first, so none of them subscribes after the subscriptions are gone.
            tasks = tuple(self._tasks)
            for task in tasks:
                task.cancel()
            if tasks:
                await wait(tasks)
            for topic in self._topics:
                self._unlisten(topic)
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
                topic = convert(params, protocol.SubscribeParams)["topic"]
                if isinstance(topic, protocol.OperationTopic):
                    self._run_in_task(topic, partial(self._subscribe_operation, request_id, topic))
                else:
                    await self._run_in_order(topic, partial(self._accept, request_id, topic))
            case protocol.UNSUBSCRIBE:
                topic = convert(params, protocol.SubscribeParams)["topic"]
                await self._run_in_order(topic, partial(self._unsubscribe, request_id, topic))
            case protocol.GET_MANIFEST:
                await self._get_manifest(request_id, params)
            case protocol.GET_METRICS:
                await self._get_metrics(request_id, params)
            case protocol.EXECUTE:
                execution = convert(params, protocol.InstanceExecuteParams)
                self._start(partial(self._execute, request_id, execution))
            case _:
                await self._send(method_not_found(request_id))

    async def _run_in_order(self, topic: protocol.Topic, request: _Request) -> None:
        """Runs the request right away, or after the request of the topic that still runs in a task."""
        if topic in self._topic_requests:
            self._run_in_task(topic, request)
        else:
            await request()

    def _run_in_task(self, topic: protocol.Topic, request: _Request) -> None:
        task = self._start(request, after=self._topic_requests.get(topic))
        self._topic_requests[topic] = task
        task.add_done_callback(partial(self._forget_request, topic))

    def _start(self, request: _Request, *, after: Task[None] | None = None) -> Task[None]:
        # Eager, because a frontend that leaves right after its request cancels the task: an execution is at the agent by
        # then, and the task would not even have started otherwise.
        task = create_task(_run_after(after, request), name="answer the frontend", eager_start=True)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    def _forget_request(self, topic: protocol.Topic, task: Task[None]) -> None:
        if self._topic_requests.get(topic) is task:
            del self._topic_requests[topic]

    async def _subscribe_operation(self, request_id: RequestId, topic: protocol.OperationTopic) -> None:
        try:
            async with self._operations.opened(topic):
                await self._accept(request_id, topic)
        except JsonRpcError as error:
            await self._send(error_response(request_id, error.code, error.message))

    async def _accept(self, request_id: RequestId, topic: protocol.Topic) -> None:
        await self._reply(request_id, None)
        # The current state is taken after the result, so it does not miss a change made while the result was sent.
        self._topics.add(topic)
        self._listen(topic)

    async def _unsubscribe(self, request_id: RequestId, topic: protocol.Topic) -> None:
        self._topics.discard(topic)
        self._unlisten(topic)
        self._pending.pop(topic, None)
        await self._reply(request_id, None)

    async def _get_manifest(self, request_id: RequestId, params: object) -> None:
        manifest_hash = convert(params, protocol.GetManifestParams)["hash"]
        manifest = self._registry.manifest(manifest_hash)
        if manifest is None:
            await self._send(error_response(request_id, protocol.MANIFEST_NOT_FOUND, "Manifest not found"))
        else:
            await self._reply(request_id, manifest)

    async def _get_metrics(self, request_id: RequestId, params: object) -> None:
        instance_id = convert(params, protocol.GetMetricsParams)["instance"]
        window = self._registry.metrics_window(instance_id)
        if window is None:
            await self._send(error_response(request_id, protocol.INSTANCE_NOT_FOUND, "Instance not found"))
        else:
            await self._reply(request_id, window)

    async def _execute(self, request_id: RequestId, params: protocol.InstanceExecuteParams) -> None:
        try:
            result = await self._executor.execute(params)
        except JsonRpcError as error:
            await self._send(error_response(request_id, error.code, error.message, error.data))
        else:
            await self._reply(request_id, result)

    def _listen(self, topic: protocol.Topic) -> None:
        """Subscribes to the topic and keeps its current state, if any, to send it."""
        match topic:
            case protocol.RegistryTopic():
                self._registry.subscribe(self._keep_registry)
                self._keep_registry(self._registry.snapshot())
            case protocol.MetricsTopic(instance=instance_id):
                self._registry.subscribe_metrics(instance_id, self._keep_metrics)
                if (current := self._registry.current_metrics(instance_id)) is not None:
                    self._keep_metrics(current)
            case protocol.OperationsTopic(instance=instance_id):
                self._operations.subscribe_operations(instance_id, self._keep_operations)
            case protocol.OperationTopic():
                self._operations.subscribe_operation(topic, self._keep_operation)

    def _unlisten(self, topic: protocol.Topic) -> None:
        match topic:
            case protocol.RegistryTopic():
                self._registry.unsubscribe(self._keep_registry)
            case protocol.MetricsTopic(instance=instance_id):
                self._registry.unsubscribe_metrics(instance_id, self._keep_metrics)
            case protocol.OperationsTopic(instance=instance_id):
                self._operations.unsubscribe_operations(instance_id, self._keep_operations)
            case protocol.OperationTopic():
                self._operations.unsubscribe_operation(topic, self._keep_operation)

    def _keep_registry(self, snapshot: protocol.Registry) -> None:
        self._keep(protocol.RegistryTopic(), snapshot)

    def _keep_metrics(self, snapshot: protocol.InstanceMetrics) -> None:
        topic = protocol.MetricsTopic(instance=snapshot["instance"])
        waiting = self._pending.get(topic)
        # The topic of metrics waits only with a snapshot of metrics, the key tells it to the type checker.
        if waiting is not None and "metrics" in waiting:
            snapshot = merge(waiting, snapshot)
        self._keep(topic, snapshot)

    def _keep_operations(self, notification: protocol.InstanceOperations) -> None:
        topic = protocol.OperationsTopic(instance=notification["instance"])
        waiting = self._pending.get(topic)
        if waiting is not None and "operations" in waiting:
            notification = merge_operations(waiting, notification)
        self._keep(topic, notification)

    def _keep_operation(self, notification: protocol.InstanceOperation) -> None:
        topic = protocol.OperationTopic(
            instance=notification["instance"],
            connected_at=notification["connected_at"],
            id=notification["operation"]["operation"]["id"],
        )
        waiting = self._pending.get(topic)
        if waiting is not None and "operation" in waiting:
            notification = merge_operation(waiting, notification)
        self._keep(topic, notification)

    def _keep(self, topic: protocol.Topic, params: _Params) -> None:
        self._pending[topic] = params
        self._pending_changed.set()

    async def _send_notifications(self) -> None:
        # A broken connection fails the send, and the loop of requests receives the disconnect.
        with suppress(WebSocketDisconnect):
            while True:
                await self._pending_changed.wait()
                self._pending_changed.clear()
                async with self._sending:
                    # Taken under the lock, so a notification dropped by `unsubscribe` is not sent after its result.
                    pending = self._pending
                    self._pending = {}
                    for topic, params in pending.items():
                        notification = protocol.Notification(jsonrpc="2.0", method=topic.method, params=params)
                        await send(self._websocket, notification)

    async def _reply(self, request_id: RequestId, result: object) -> None:
        await self._send(Response(jsonrpc="2.0", id=request_id, result=result))

    async def _send(self, message: Response[object] | ErrorResponse) -> None:
        async with self._sending:
            await send(self._websocket, message)


async def _run_after(earlier: Task[None] | None, request: _Request) -> None:
    if earlier is not None:
        await wait([earlier])
    # A broken connection fails the send, and the loop of requests receives the disconnect.
    with suppress(WebSocketDisconnect):
        await request()
