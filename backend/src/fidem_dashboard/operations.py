"""The feed of operations of the instances: the server follows a topic at the agent while frontends subscribe to it.

One subscription at the agent serves all the frontends of a topic. The server merges the notifications of the agent
into the state of the topic, so a new frontend gets the state from the server, without a request to the agent. The
list of operations of an instance lives through its reconnections, like its metrics, and one operation lives with
the connection it ran in: the numbers of the operations start again when the process restarts.
"""

from asyncio import Event, timeout
from collections.abc import AsyncGenerator, Callable, Generator, MutableMapping, MutableSet, Sequence
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass, field
from datetime import timedelta
from enum import Enum, auto
from logging import INFO, WARNING, getLogger
from operator import itemgetter
from typing import Final, Protocol

from fidem.ext.dashboard.operations import MAX_FINISHED_OPERATIONS
from fidem.ext.dashboard.protocol import (
    METHOD_NOT_FOUND,
    OPERATION_NOT_FOUND,
    SUBSCRIBE,
    UNSUBSCRIBE,
    Operation,
    Operations,
    OperationSummary,
    SubscriptionParams,
)

from fidem_dashboard import protocol
from fidem_dashboard.jsonrpc import JsonRpcError
from fidem_dashboard.registry import Instance

__all__ = [
    "AgentLink",
    "OnAnswer",
    "OperationListener",
    "OperationsHub",
    "OperationsListener",
    "merge_operation",
    "merge_operations",
]

_logger = getLogger(__name__)

_SUBSCRIBE_TIMEOUT: Final = timedelta(seconds=10)

type OperationsListener = Callable[[protocol.InstanceOperations], None]
type OperationListener = Callable[[protocol.InstanceOperation], None]
type OnAnswer = Callable[[JsonRpcError | None], None]
"""Takes the answer of the agent to a request: `None` for a result, or its error."""


class AgentLink(Protocol):
    """Sends requests to the agent over one connection."""

    def request(self, method: str, params: SubscriptionParams, on_answer: OnAnswer) -> None:
        """Sends the request in the background.

        The loop of the connection calls `on_answer` before it takes the next message of the agent, so the
        notifications that follow the answer find the subscription answered. If the connection ends first,
        `on_answer` is not called: the hub learns it from `disconnect` or from the next `connect` of the instance.
        """
        ...


def merge_operations(
    older: protocol.InstanceOperations,
    newer: protocol.InstanceOperations,
) -> protocol.InstanceOperations:
    """The notification that would have come instead of both.

    A full newer notification replaces the older one: it starts a subscription, maybe of a new connection. Otherwise
    an operation of the newer one replaces the operation with the same number. The list keeps the running operations
    and the finished ones the agent keeps, and a partial list counts the finished operations it loses in `dropped`. A full
    list loses nothing for its receiver, so its `dropped` is 0.
    """
    if newer["operations"]["full"]:
        return newer
    by_id = {operation["id"]: operation for operation in older["operations"]["operations"]}
    by_id.update((operation["id"], operation) for operation in newer["operations"]["operations"])
    kept, lost = _keep_last_finished(sorted(by_id.values(), key=itemgetter("id")))
    full = older["operations"]["full"]
    dropped = 0 if full else older["operations"]["dropped"] + newer["operations"]["dropped"] + lost
    return protocol.InstanceOperations(
        instance=newer["instance"],
        connected_at=newer["connected_at"],
        operations=Operations(full=full, operations=kept, dropped=dropped),
    )


def _keep_last_finished(operations: Sequence[OperationSummary]) -> tuple[list[OperationSummary], int]:
    """The operations without the finished ones the agent no longer keeps, and how many of them are gone."""
    lost = max(0, sum(operation["status"] != "running" for operation in operations) - MAX_FINISHED_OPERATIONS)
    kept: list[OperationSummary] = []
    to_lose = lost
    for operation in operations:
        if to_lose and operation["status"] != "running":
            to_lose -= 1
        else:
            kept.append(operation)
    return kept, lost


def merge_operation(older: protocol.InstanceOperation, newer: protocol.InstanceOperation) -> protocol.InstanceOperation:
    """The notification that would have come instead of both.

    A full newer notification replaces the older one. Otherwise the row of the operation comes from the newer one,
    and a step of the newer one replaces the step with the same number.
    """
    if newer["operation"]["full"]:
        return newer
    by_index = {step["index"]: step for step in older["operation"]["steps"]}
    by_index.update((step["index"], step) for step in newer["operation"]["steps"])
    return protocol.InstanceOperation(
        instance=newer["instance"],
        connected_at=newer["connected_at"],
        operation=Operation(
            full=older["operation"]["full"],
            operation=newer["operation"]["operation"],
            steps=sorted(by_index.values(), key=itemgetter("index")),
        ),
    )


class OperationsHub:
    """The topics of the feed of operations that frontends subscribe to, and the agents they come from."""

    def __init__(self, *, subscribe_timeout: timedelta = _SUBSCRIBE_TIMEOUT) -> None:
        self._subscribe_timeout: timedelta = subscribe_timeout
        """How long a frontend waits for the answer of the agent to the subscription to an operation: the tests pass
        a short one."""
        self._agents: MutableMapping[str, _Agent] = {}
        """The current connection of each instance ID."""
        self._lists: MutableMapping[str, _List] = {}
        """The lists of operations with subscribers by instance ID: an instance need not be connected."""

    # ── Agents ────────────────────────────────────────────

    def connect(self, instance: Instance, link: AgentLink) -> None:
        """Takes the connection of the instance after its `hello`, it replaces the connection with the same ID."""
        replaced = self._agents.get(instance.id)
        if replaced is not None:
            replaced.close()
        self._agents[instance.id] = _Agent(instance, link, list_wanted=lambda: instance.id in self._lists)
        self._follow_list(instance.id)

    def disconnect(self, instance: Instance) -> None:
        """Ends the operations of the connection, unless a new connection has replaced it already."""
        agent = self._current(instance)
        if agent is not None:
            del self._agents[instance.id]
            agent.close()

    def add_operations(self, instance: Instance, operations: Operations) -> None:
        """Takes the notification `operations` of the agent, unless the server has unsubscribed from the list."""
        agent = self._current(instance)
        listed = self._lists.get(instance.id)
        if agent is None or listed is None or not agent.list_subscription.active:
            return
        listed.add(
            protocol.InstanceOperations(
                instance=instance.id,
                connected_at=agent.connected_at,
                operations=operations,
            ),
        )

    def add_operation(self, instance: Instance, operation: Operation) -> None:
        """Takes the notification `operation` of the agent, unless the server has unsubscribed from the operation."""
        agent = self._current(instance)
        followed = None if agent is None else agent.operations.get(operation["operation"]["id"])
        if agent is None or followed is None:
            return
        followed.add(
            protocol.InstanceOperation(
                instance=instance.id,
                connected_at=agent.connected_at,
                operation=operation,
            ),
        )

    # ── Frontends ─────────────────────────────────────────

    def subscribe_operations(self, instance_id: str, listener: OperationsListener) -> None:
        """Calls the listener with the current list, if any, then with each notification. It must not raise."""
        listed = self._lists.get(instance_id)
        if listed is None:
            listed = _List()
            self._lists[instance_id] = listed
        listed.subscribe(listener)
        self._follow_list(instance_id)

    def unsubscribe_operations(self, instance_id: str, listener: OperationsListener) -> None:
        """The last subscriber takes the list away: the server unsubscribes at the agent and forgets the list."""
        listed = self._lists.get(instance_id)
        if listed is None:
            return
        listed.listeners.discard(listener)
        if not listed.listeners:
            del self._lists[instance_id]
            self._follow_list(instance_id)

    @asynccontextmanager
    async def opened(self, topic: protocol.OperationTopic) -> AsyncGenerator[None]:
        """Waits until the agent sends the operation, raises `JsonRpcError` with the answer to the frontend.

        The server keeps the subscription at the agent while the block answers the frontend and subscribes it.
        """
        followed = self._connection_of(topic).operation(topic.id)
        with followed.held():
            await self._wait_until_sent(topic, followed)
            yield

    async def _wait_until_sent(self, topic: protocol.OperationTopic, followed: _FollowedOperation) -> None:
        seconds = self._subscribe_timeout.total_seconds()
        try:
            async with timeout(seconds):
                await followed.sent()
        except TimeoutError:
            raise JsonRpcError(
                protocol.INTERNAL_ERROR, f"Internal error: no answer of the agent in {seconds} s"
            ) from None
        except _ConnectionEndedError:
            # The answer of a new subscription now: the instance has left or reconnected.
            raise self._missing(topic) from None
        except JsonRpcError as error:
            if error.code == OPERATION_NOT_FOUND:
                raise _operation_not_found() from None
            raise JsonRpcError(
                protocol.INTERNAL_ERROR,
                f"Internal error: the agent answered {error.code} {error.message}",
            ) from None

    def subscribe_operation(self, topic: protocol.OperationTopic, listener: OperationListener) -> None:
        """Calls the listener with the current state, if any, then with each notification. It must not raise.

        A subscription to an operation of an ended connection gets nothing.
        """
        agent = self._following(topic)
        if agent is not None:
            agent.operation(topic.id).subscribe(listener)

    def unsubscribe_operation(self, topic: protocol.OperationTopic, listener: OperationListener) -> None:
        agent = self._following(topic)
        followed = None if agent is None else agent.operations.get(topic.id)
        if followed is not None:
            followed.unsubscribe(listener)

    def _follow_list(self, instance_id: str) -> None:
        agent = self._agents.get(instance_id)
        if agent is not None:
            agent.list_subscription.follow()

    def _current(self, instance: Instance) -> _Agent | None:
        agent = self._agents.get(instance.id)
        return agent if agent is not None and agent.instance is instance else None

    def _following(self, topic: protocol.OperationTopic) -> _Agent | None:
        """The connection the operation ran in, `None` if it has ended."""
        agent = self._agents.get(topic.instance)
        return agent if agent is not None and agent.connected_at == topic.connected_at else None

    def _connection_of(self, topic: protocol.OperationTopic) -> _Agent:
        """The connection the operation ran in, raises `JsonRpcError` with the answer to the frontend."""
        agent = self._following(topic)
        if agent is None:
            raise self._missing(topic)
        return agent

    def _missing(self, topic: protocol.OperationTopic) -> JsonRpcError:
        """The answer to the frontend when the connection of the operation has ended."""
        if topic.instance in self._agents:
            return _operation_not_found()
        return JsonRpcError(protocol.INSTANCE_NOT_FOUND, "Instance not found")


def _operation_not_found() -> JsonRpcError:
    return JsonRpcError(protocol.OPERATION_NOT_FOUND, "Operation not found")


class _ConnectionEndedError(Exception):
    """The connection of the agent has ended before its answer."""


@dataclass(eq=False)
class _List:
    """The list of operations of an instance and its subscribers."""

    listeners: MutableSet[OperationsListener] = field(default_factory=set)
    state: protocol.InstanceOperations | None = None
    """A full list: the notifications of the subscription merged, or the list of the previous connection."""

    def subscribe(self, listener: OperationsListener) -> None:
        self.listeners.add(listener)
        if self.state is not None:
            listener(self.state)

    def add(self, notification: protocol.InstanceOperations) -> None:
        self.state = notification if self.state is None else merge_operations(self.state, notification)
        for listener in tuple(self.listeners):
            listener(notification)


class _Agent:
    """One connection of an agent: the subscriptions of the server in it."""

    def __init__(self, instance: Instance, link: AgentLink, *, list_wanted: Callable[[], bool]) -> None:
        self.instance: Final = instance
        self.connected_at: Final = instance.connected_at.isoformat()
        """The time of the connection as the topics and the notifications give it."""
        self._link: AgentLink = link
        self.list_subscription: Final = _Subscription(
            link,
            SubscriptionParams(topic={"kind": "operations"}),
            instance_id=instance.id,
            wanted=list_wanted,
        )
        self.operations: Final[MutableMapping[int, _FollowedOperation]] = {}
        """The operations the server follows by number, or waits to follow."""

    def operation(self, operation_id: int) -> _FollowedOperation:
        followed = self.operations.get(operation_id)
        if followed is None:
            followed = _FollowedOperation(
                self._link,
                operation_id,
                instance_id=self.instance.id,
                forget=lambda: self.operations.pop(operation_id, None),
            )
            self.operations[operation_id] = followed
        return followed

    def close(self) -> None:
        """The connection has ended: the subscriptions send nothing more, their subscribers get nothing."""
        self.list_subscription.close()
        for followed in self.operations.values():
            followed.close()
        self.operations.clear()


class _FollowedOperation:
    """One operation of a connection, its subscribers and its state.

    After the final status the agent ends the subscription itself, and the server keeps the result for new
    subscribers. The last subscriber takes the operation away: the server unsubscribes at the agent if the agent still
    sends it, and forgets the state.
    """

    def __init__(
        self,
        link: AgentLink,
        operation_id: int,
        *,
        instance_id: str,
        forget: Callable[[], object],
    ) -> None:
        self._forget: Callable[[], object] = forget
        self._listeners: set[OperationListener] = set()
        self._waiters: int = 0
        """The frontends waiting for the answer of the agent to the subscription."""
        self._state: protocol.InstanceOperation | None = None
        self._subscription: _Subscription = _Subscription(
            link,
            SubscriptionParams(topic={"kind": "operation", "id": operation_id}),
            instance_id=instance_id,
            wanted=self._wanted,
            on_answer=self._forget_when_unused,
        )

    @contextmanager
    def held(self) -> Generator[None]:
        """Keeps the subscription at the agent while a frontend waits for it and subscribes."""
        self._waiters += 1
        try:
            self._subscription.follow()
            yield
        finally:
            self._waiters -= 1
            self._update()

    async def sent(self) -> None:
        """Waits until the agent sends the operation, raises its error or `_ConnectionEndedError`.

        The server keeps the final state after the agent has ended the subscription.
        """
        while self._state is None and not self._subscription.active:
            if self._subscription.error is not None:
                raise self._subscription.error
            await self._subscription.changed()

    def subscribe(self, listener: OperationListener) -> None:
        self._listeners.add(listener)
        if self._state is not None:
            listener(self._state)
        self._subscription.follow()

    def unsubscribe(self, listener: OperationListener) -> None:
        """The last subscriber takes the operation away. A frontend that has not subscribed changes nothing: another
        one may wait for the operation."""
        if listener not in self._listeners:
            return
        self._listeners.remove(listener)
        if not self._listeners:
            self._state = None
            self._update()

    def add(self, notification: protocol.InstanceOperation) -> None:
        if not self._subscription.active:
            return
        self._state = notification if self._state is None else merge_operation(self._state, notification)
        if notification["operation"]["operation"]["status"] != "running":
            self._subscription.end()
        for listener in tuple(self._listeners):
            listener(notification)

    def close(self) -> None:
        self._subscription.close()

    def _wanted(self) -> bool:
        finished = self._state is not None and self._state["operation"]["operation"]["status"] != "running"
        return bool(self._listeners or self._waiters) and not finished

    def _update(self) -> None:
        self._subscription.follow()
        self._forget_when_unused()

    def _forget_when_unused(self) -> None:
        if not self._listeners and not self._waiters and self._subscription.idle:
            self._forget()


class _State(Enum):
    IDLE = auto()
    """The agent sends nothing, and no request is on its way."""
    SUBSCRIBING = auto()
    ACTIVE = auto()
    """The agent sends the notifications of the topic, and the server takes them."""
    UNSUBSCRIBING = auto()
    """The server takes nothing more: a notification that comes before the answer is not taken."""


class _Subscription:
    """The subscription of the server to one topic of one connection of an agent.

    After each change of the subscribers and each answer of the agent the server compares whether it wants the
    subscription with whether the agent has it, and sends the next request when they differ. One request goes at a
    time, so a late answer only leads to the next request. A refusal to subscribe or the end of the connection stops
    the subscription for good.
    """

    def __init__(
        self,
        link: AgentLink,
        params: SubscriptionParams,
        *,
        instance_id: str,
        wanted: Callable[[], bool],
        on_answer: Callable[[], None] = lambda: None,
    ) -> None:
        self._link: AgentLink = link
        self._params: SubscriptionParams = params
        self._instance_id: str = instance_id
        self._wanted: Callable[[], bool] = wanted
        self._on_answer: Callable[[], None] = on_answer
        self._state: _State = _State.IDLE
        self._changed: Event = Event()
        """Set and replaced on each answer and at the end of the connection: it wakes everyone waiting for it."""
        self.error: JsonRpcError | _ConnectionEndedError | None = None
        """Why the subscription has stopped for good."""

    @property
    def active(self) -> bool:
        """The agent sends the notifications of the topic, and the server takes them."""
        return self._state is _State.ACTIVE

    @property
    def idle(self) -> bool:
        """No request is on its way, and the agent sends nothing."""
        return self._state is _State.IDLE

    def follow(self) -> None:
        """Sends the next request if the wish of the server differs from what the agent has."""
        if self.error is not None:
            return
        wanted = self._wanted()
        if wanted and self._state is _State.IDLE:
            self._request(SUBSCRIBE, _State.SUBSCRIBING)
        elif not wanted and self._state is _State.ACTIVE:
            self._request(UNSUBSCRIBE, _State.UNSUBSCRIBING)

    async def changed(self) -> None:
        """Waits for the next answer of the agent or the end of the connection."""
        await self._changed.wait()

    def end(self) -> None:
        """The agent has ended the subscription itself."""
        self._state = _State.IDLE

    def close(self) -> None:
        """The connection has ended: its answers change nothing."""
        self._state = _State.IDLE
        if self.error is None:
            self.error = _ConnectionEndedError()
        self._wake()

    def _request(self, method: str, state: _State) -> None:
        self._state = state
        self._link.request(method, self._params, self._answered)

    def _answered(self, error: JsonRpcError | None) -> None:
        if self.error is not None:
            # A replaced connection answers until it closes, but the server takes nothing from it.
            return
        subscribing = self._state is _State.SUBSCRIBING
        self._state = _State.ACTIVE if subscribing and error is None else _State.IDLE
        if error is not None:
            self._log_refusal(SUBSCRIBE if subscribing else UNSUBSCRIBE, error)
            if subscribing:
                self.error = error
        self._wake()
        self.follow()
        self._on_answer()

    def _wake(self) -> None:
        self._changed.set()
        self._changed = Event()

    def _log_refusal(self, method: str, error: JsonRpcError) -> None:
        if error.code == OPERATION_NOT_FOUND:
            return
        # An agent of fidem 0.3 has no feed of operations, and it is not a fault of the agent.
        _logger.log(
            INFO if error.code == METHOD_NOT_FOUND else WARNING,
            "Instance %s refused %s %s: %s",
            self._instance_id,
            method,
            self._topic_name(),
            error,
        )

    def _topic_name(self) -> str:
        topic = self._params["topic"]
        return f"operation {topic['id']}" if topic["kind"] == "operation" else topic["kind"]
