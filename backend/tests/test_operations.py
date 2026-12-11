"""The merging of the notifications and the hub of the topics, without the server: a fake link stands for the agent."""

from asyncio import TaskGroup
from copy import replace
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import pytest
from fidem.ext.dashboard.protocol import (
    METHOD_NOT_FOUND,
    OPERATION_NOT_FOUND,
    SUBSCRIBE,
    UNSUBSCRIBE,
    OperationSummary,
)

from fidem_dashboard import protocol
from fidem_dashboard.jsonrpc import JsonRpcError
from fidem_dashboard.operations import AgentLink, OperationsHub, merge_operation, merge_operations
from fidem_dashboard.registry import Instance
from tests.agents import FakeLink, fake_instance, operation_state, operations, step, summary

LIST: Final = {"kind": "operations"}
INSTANCE: Final = fake_instance()


def listed(*summaries: OperationSummary, full: bool = False, dropped: int = 0) -> protocol.InstanceOperations:
    return protocol.InstanceOperations(
        instance=INSTANCE.id,
        connected_at=INSTANCE.connected_at.isoformat(),
        operations=operations(*summaries, full=full, dropped=dropped),
    )


def followed(
    row: OperationSummary,
    *steps: Any,
    full: bool = False,
    instance: Instance = INSTANCE,
) -> protocol.InstanceOperation:
    return protocol.InstanceOperation(
        instance=instance.id,
        connected_at=instance.connected_at.isoformat(),
        operation=operation_state(row, *steps, full=full),
    )


class TestMergeOperations:
    def test_replaces_operations_by_number_and_adds_new_ones_in_order(self) -> None:
        older = listed(summary(1), summary(2, status="running"), full=True)
        newer = listed(summary(3, status="running"), summary(2))

        merged = merge_operations(older, newer)

        assert merged == listed(summary(1), summary(2), summary(3, status="running"), full=True)

    def test_keeps_running_and_last_200_finished_operations(self) -> None:
        older = listed(summary(1, status="running"), *(summary(number) for number in range(2, 202)), full=True)
        newer = listed(summary(202), summary(203))

        merged = merge_operations(older, newer)

        kept = [operation["id"] for operation in merged["operations"]["operations"]]
        assert kept == [1, *range(4, 204)]
        assert merged["operations"]["dropped"] == 0

    def test_counts_lost_finished_operations_of_partial_list_as_dropped(self) -> None:
        older = listed(*(summary(number) for number in range(1, 200)), dropped=3)
        newer = listed(summary(200), summary(201), summary(202), dropped=5)

        merged = merge_operations(older, newer)

        assert not merged["operations"]["full"]
        assert merged["operations"]["dropped"] == 3 + 5 + 2
        assert merged["operations"]["operations"][0]["id"] == 3

    def test_takes_newer_full_list_whole(self) -> None:
        older = listed(summary(7), full=True)
        newer = listed(summary(1, status="running"), full=True)

        assert merge_operations(older, newer) == newer


class TestMergeOperation:
    def test_replaces_steps_by_number_and_takes_row_of_newer(self) -> None:
        older = followed(summary(1, status="running"), step(0, duration=None), step(1, duration=None), full=True)
        newer = followed(summary(1), step(2), step(1), step(0))

        merged = merge_operation(older, newer)

        assert merged == followed(summary(1), step(0), step(1), step(2), full=True)

    def test_takes_newer_full_state_whole(self) -> None:
        older = followed(summary(1, status="running"), step(0, duration=None), step(1), full=True)
        newer = followed(summary(1), step(0), full=True)

        assert merge_operation(older, newer) == newer


# ── The hub ───────────────────────────────────────────────


class Listener:
    def __init__(self) -> None:
        self.notifications: list[Any] = []

    def __call__(self, notification: Any) -> None:
        self.notifications.append(notification)


async def open_or_error(hub: OperationsHub, topic: protocol.OperationTopic) -> JsonRpcError | None:
    """Opens the operation as a frontend does and returns the error it answers with."""
    try:
        async with hub.opened(topic):
            pass
    except JsonRpcError as error:
        return error
    return None


async def subscribe_operation(hub: OperationsHub, topic: protocol.OperationTopic, listener: Listener) -> None:
    """Subscribes to the operation as a frontend does."""
    async with hub.opened(topic):
        hub.subscribe_operation(topic, listener)


def connected(hub: OperationsHub, link: AgentLink, *, at: datetime | None = None) -> Instance:
    instance = fake_instance() if at is None else replace(fake_instance(), connected_at=at)
    hub.connect(instance, link)
    return instance


def operation_topic(instance: Instance, operation_id: int = 1) -> protocol.OperationTopic:
    return protocol.OperationTopic(
        instance=instance.id,
        connected_at=instance.connected_at.isoformat(),
        id=operation_id,
    )


@pytest.fixture
def hub() -> OperationsHub:
    return OperationsHub(subscribe_timeout=timedelta(seconds=0.2))


@pytest.fixture
def link() -> FakeLink:
    return FakeLink()


class TestList:
    async def test_subscribes_once_for_two_listeners_and_gives_state_to_second(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        first = Listener()
        second = Listener()

        hub.subscribe_operations(instance.id, first)
        request = await link.next_request()
        request.accept()
        hub.add_operations(instance, operations(summary(1), full=True))
        hub.subscribe_operations(instance.id, second)

        assert (request.method, request.topic) == (SUBSCRIBE, LIST)
        await link.assert_no_request()
        assert [notification["operations"]["full"] for notification in first.notifications] == [True]
        assert second.notifications == first.notifications

    async def test_unsubscribes_when_last_listener_leaves_and_forgets_list(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        first = Listener()
        second = Listener()
        hub.subscribe_operations(instance.id, first)
        (await link.next_request()).accept()
        hub.add_operations(instance, operations(summary(1), full=True))

        hub.unsubscribe_operations(instance.id, first)
        unsubscription = await link.next_request()
        unsubscription.accept()
        hub.subscribe_operations(instance.id, second)
        subscription = await link.next_request()

        assert unsubscription.method == UNSUBSCRIBE
        assert subscription.method == SUBSCRIBE
        assert second.notifications == []

    async def test_counts_listener_subscribed_twice_once(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)
        listener = Listener()
        hub.subscribe_operations(instance.id, listener)
        (await link.next_request()).accept()
        hub.add_operations(instance, operations(summary(1), full=True))

        hub.subscribe_operations(instance.id, listener)
        hub.unsubscribe_operations(instance.id, listener)

        assert len(listener.notifications) == 2
        assert (await link.next_request()).method == UNSUBSCRIBE

    async def test_skips_notification_after_unsubscription_is_sent(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)
        first = Listener()
        second = Listener()
        hub.subscribe_operations(instance.id, first)
        (await link.next_request()).accept()

        hub.unsubscribe_operations(instance.id, first)
        hub.subscribe_operations(instance.id, second)
        hub.add_operations(instance, operations(summary(1), full=True))

        assert second.notifications == []

    async def test_resubscribes_after_unsubscription_when_listener_comes_back(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        listener = Listener()
        hub.subscribe_operations(instance.id, listener)
        (await link.next_request()).accept()

        hub.unsubscribe_operations(instance.id, listener)
        unsubscription = await link.next_request()
        hub.subscribe_operations(instance.id, listener)
        await link.assert_no_request()
        unsubscription.accept()

        assert (await link.next_request()).method == SUBSCRIBE

    async def test_keeps_list_of_disconnected_instance_until_new_connection_replaces_it(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        first = Listener()
        hub.subscribe_operations(instance.id, first)
        (await link.next_request()).accept()
        hub.add_operations(instance, operations(summary(1, status="running"), full=True))
        hub.disconnect(instance)

        second = Listener()
        hub.subscribe_operations(instance.id, second)
        new_link = FakeLink()
        new_instance = connected(hub, new_link, at=datetime.now(UTC) + timedelta(seconds=1))
        (await new_link.next_request()).accept()
        hub.add_operations(new_instance, operations(full=True))

        assert second.notifications[0] == first.notifications[0]
        latest = second.notifications[-1]
        assert latest["connected_at"] == new_instance.connected_at.isoformat()
        assert latest["operations"] == operations(full=True)

    async def test_does_not_subscribe_again_after_refusal(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)
        first = Listener()
        hub.subscribe_operations(instance.id, first)
        (await link.next_request()).refuse(METHOD_NOT_FOUND, "Method not found")

        hub.subscribe_operations(instance.id, Listener())

        await link.assert_no_request()

    async def test_skips_notification_of_replaced_connection(self, hub: OperationsHub, link: FakeLink) -> None:
        old = connected(hub, link)
        listener = Listener()
        hub.subscribe_operations(old.id, listener)
        (await link.next_request()).accept()

        connected(hub, FakeLink(), at=datetime.now(UTC) + timedelta(seconds=1))
        hub.add_operations(old, operations(summary(1), full=True))

        assert listener.notifications == []


class TestOperation:
    async def test_answers_two_waiters_with_one_subscription(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)
        topic = operation_topic(instance)

        async with TaskGroup() as group:
            first = group.create_task(open_or_error(hub, topic))
            second = group.create_task(open_or_error(hub, topic))
            request = await link.next_request()
            await link.assert_no_request()
            request.accept()

        assert (request.method, request.topic) == (SUBSCRIBE, {"kind": "operation", "id": 1})
        assert (first.result(), second.result()) == (None, None)

    async def test_keeps_final_state_and_does_not_unsubscribe_after_it(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        topic = operation_topic(instance)
        first = Listener()
        async with TaskGroup() as group:
            group.create_task(subscribe_operation(hub, topic, first))
            (await link.next_request()).accept()
        hub.add_operation(instance, operation_state(summary(1, status="running"), step(0, duration=None), full=True))
        hub.add_operation(instance, operation_state(summary(1), step(0)))
        hub.add_operation(instance, operation_state(summary(1), step(0)))

        second = Listener()
        await subscribe_operation(hub, topic, second)
        hub.unsubscribe_operation(topic, first)
        hub.unsubscribe_operation(topic, second)

        assert len(first.notifications) == 2
        assert second.notifications == [followed(summary(1), step(0), full=True, instance=instance)]
        await link.assert_no_request()

    async def test_takes_final_state_that_comes_before_frontend_subscribes(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        topic = operation_topic(instance)
        listener = Listener()

        async with TaskGroup() as group:
            group.create_task(subscribe_operation(hub, topic, listener))
            (await link.next_request()).accept()
            hub.add_operation(instance, operation_state(summary(1), step(0), full=True))

        assert listener.notifications == [followed(summary(1), step(0), full=True, instance=instance)]
        await link.assert_no_request()

    async def test_keeps_operation_when_frontend_that_has_not_subscribed_unsubscribes(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        topic = operation_topic(instance)
        async with TaskGroup() as group:
            group.create_task(subscribe_operation(hub, topic, Listener()))
            (await link.next_request()).accept()
            hub.add_operation(instance, operation_state(summary(1), step(0), full=True))

        hub.unsubscribe_operation(topic, Listener())
        later = Listener()
        await subscribe_operation(hub, topic, later)

        assert later.notifications == [followed(summary(1), step(0), full=True, instance=instance)]
        await link.assert_no_request()

    async def test_unsubscribes_after_late_answer(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)

        with pytest.raises(JsonRpcError) as raised:
            await subscribe_operation(hub, operation_topic(instance), Listener())
        (await link.next_request()).accept()

        assert (raised.value.code, raised.value.message) == (
            protocol.INTERNAL_ERROR,
            "Internal error: no answer of the agent in 0.2 s",
        )
        assert (await link.next_request()).method == UNSUBSCRIBE

    @pytest.mark.parametrize(
        argnames=("code", "message", "expected"),
        argvalues=[
            pytest.param(
                OPERATION_NOT_FOUND,
                "Operation not found",
                (protocol.OPERATION_NOT_FOUND, "Operation not found"),
                id="not-found",
            ),
            pytest.param(
                METHOD_NOT_FOUND,
                "Method not found",
                (protocol.INTERNAL_ERROR, "Internal error: the agent answered -32601 Method not found"),
                id="other",
            ),
        ],
    )
    async def test_answers_error_of_agent(
        self,
        hub: OperationsHub,
        link: FakeLink,
        code: int,
        message: str,
        expected: tuple[int, str],
    ) -> None:
        instance = connected(hub, link)

        async with TaskGroup() as group:
            opening = group.create_task(open_or_error(hub, operation_topic(instance)))
            (await link.next_request()).refuse(code, message)

        error = opening.result()
        assert error is not None
        assert (error.code, error.message) == expected

    async def test_answers_unknown_instance_and_other_connection(self, hub: OperationsHub, link: FakeLink) -> None:
        instance = connected(hub, link)
        unknown = protocol.OperationTopic(instance="unknown:1", connected_at=instance.connected_at.isoformat(), id=1)
        other = protocol.OperationTopic(instance=instance.id, connected_at="2000-01-01T00:00:00+00:00", id=1)

        unknown_error = await open_or_error(hub, unknown)
        other_error = await open_or_error(hub, other)

        assert unknown_error is not None
        assert other_error is not None
        assert (unknown_error.code, other_error.code) == (protocol.INSTANCE_NOT_FOUND, protocol.OPERATION_NOT_FOUND)

    async def test_answers_as_new_subscription_when_connection_ends_while_waiting(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        left = connected(hub, link)
        replaced_link = FakeLink()

        async with TaskGroup() as group:
            left_opening = group.create_task(open_or_error(hub, operation_topic(left)))
            await link.next_request()
            hub.disconnect(left)
        replaced = connected(hub, replaced_link)
        async with TaskGroup() as group:
            replaced_opening = group.create_task(open_or_error(hub, operation_topic(replaced)))
            await replaced_link.next_request()
            connected(hub, FakeLink(), at=datetime.now(UTC) + timedelta(seconds=1))

        assert [error.code for error in (left_opening.result(), replaced_opening.result()) if error is not None] == [
            protocol.INSTANCE_NOT_FOUND,
            protocol.OPERATION_NOT_FOUND,
        ]

    async def test_ends_operations_of_connection_without_notification(
        self,
        hub: OperationsHub,
        link: FakeLink,
    ) -> None:
        instance = connected(hub, link)
        topic = operation_topic(instance)
        listener = Listener()
        async with TaskGroup() as group:
            group.create_task(subscribe_operation(hub, topic, listener))
            (await link.next_request()).accept()

        hub.disconnect(instance)
        hub.add_operation(instance, operation_state(summary(1), step(0), full=True))
        hub.unsubscribe_operation(topic, listener)

        assert listener.notifications == []
        await link.assert_no_request()
