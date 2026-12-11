"""The topics `operations` and `operation` of the frontend channel: a real agent, and a fake one for what it never does."""

from collections.abc import Callable, Sequence
from datetime import timedelta
from logging import INFO
from typing import Any

import pytest
from fidem.ext.dashboard.protocol import (
    INVALID_PARAMS,
    METHOD_NOT_FOUND,
    SUBSCRIBE,
    UNSUBSCRIBE,
)
from websockets.asyncio.client import ClientConnection

from fidem_dashboard import protocol
from fidem_dashboard.operations import OperationsHub
from fidem_dashboard.registry import Registry
from tests.agents import (
    FAKE_INSTANCE,
    FakeLink,
    Ping,
    answer,
    fake_instance,
    hello_params,
    instance_id,
    join,
    one_instance,
    operation_state,
    operations,
    ping,
    receive,
    receive_request,
    refuse,
    send_operation,
    step,
    summary,
)
from tests.conftest import ConnectClient, ConnectFrontend, RunAgent, WaitForRegistry
from tests.frontends import call, error, request, result


def list_topic(instance: str) -> object:
    return {"topic": {"kind": "operations", "instance": instance}}


def operation_topic(instance: str, connected_at: str, operation_id: int = 1) -> object:
    return {"topic": {"kind": "operation", "instance": instance, "connected_at": connected_at, "id": operation_id}}


def connected_at(registry: Registry, instance: str) -> str:
    """The time the instance connected, as the snapshot of the registry gives it to the frontend."""
    for application in registry.snapshot()["applications"]:
        for version in application["versions"]:
            for role in version["roles"]:
                for group in role["manifests"]:
                    for listed in group["instances"]:
                        if listed["id"] == instance:
                            return listed["connected_at"]
    raise AssertionError(f"no instance {instance} in the registry")


async def receive_until(client: ClientConnection, method: str, done: Callable[[Any], object]) -> Sequence[Any]:
    """Receives the notifications of the method until one is done."""
    notifications: list[Any] = []
    while not notifications or not done(notifications[-1]["params"]):
        message = await receive(client)
        assert message["method"] == method, message
        notifications.append(message)
    return notifications


async def assert_nothing_more(client: ClientConnection) -> None:
    """The answer to a request that comes after any notification shows that none came before it."""
    reply = await call(client, protocol.GET_MANIFEST, {"hash": "unknown"}, request_id=99)
    assert reply == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found", request_id=99)


@pytest.mark.usefixtures("fast_metrics")
class TestOperations:
    async def test_sends_list_of_agent_then_its_changes(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
    ) -> None:
        async with run_agent(pid=1, definitions=[ping]) as fidem, connect_frontend() as frontend:
            await wait_for_registry(one_instance(fidem, pid=1))
            await fidem.handle(Ping())
            reply = await call(frontend, protocol.SUBSCRIBE, list_topic(instance_id(1)))
            current = await receive(frontend)
            await fidem.handle(Ping())
            changes = await receive_until(
                frontend, protocol.OPERATIONS, lambda params: params["operations"]["operations"]
            )
            expected_connected_at = connected_at(registry, instance_id(1))

        assert reply == result(None)
        assert current["params"]["instance"] == instance_id(1)
        assert current["params"]["connected_at"] == expected_connected_at
        assert current["params"]["operations"]["full"]
        [handled] = current["params"]["operations"]["operations"]
        assert (handled["id"], handled["name"], handled["kind"], handled["status"]) == (
            1,
            "ping",
            "query_handler",
            "succeeded",
        )
        assert not changes[-1]["params"]["operations"]["full"]
        assert [operation["id"] for operation in changes[-1]["params"]["operations"]["operations"]] == [2]

    async def test_gives_current_list_to_second_frontend(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=[ping]) as fidem,
            connect_frontend() as first,
            connect_frontend() as second,
        ):
            await wait_for_registry(one_instance(fidem, pid=1))
            await fidem.handle(Ping())
            await call(first, protocol.SUBSCRIBE, list_topic(instance_id(1)))
            first_list = await receive(first)
            await call(second, protocol.SUBSCRIBE, list_topic(instance_id(1)))
            second_list = await receive(second)

        assert second_list == first_list

    async def test_subscribes_once_instance_connects_and_replaces_list_after_reconnection(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
    ) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, protocol.SUBSCRIBE, list_topic(instance_id(1)))
            async with run_agent(pid=1):
                first = await receive(frontend)
            async with run_agent(pid=1):
                second = await receive(frontend)

        assert reply == result(None)
        assert first["params"]["operations"] == operations(full=True)
        assert second["params"]["operations"] == operations(full=True)
        assert second["params"]["connected_at"] != first["params"]["connected_at"]

    async def test_answers_subscription_when_agent_has_no_feed(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        caplog.set_level(INFO, logger="fidem_dashboard")
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            reply = await call(frontend, protocol.SUBSCRIBE, list_topic(FAKE_INSTANCE))
            request_id, params = await receive_request(client, SUBSCRIBE)
            await refuse(client, request_id, METHOD_NOT_FOUND, "Method not found")

            await assert_nothing_more(frontend)

        assert reply == result(None)
        assert params == {"topic": {"kind": "operations"}}
        assert f"Instance {FAKE_INSTANCE} refused subscribe operations: -32601 Method not found" in caplog.messages

    async def test_merges_notifications_waiting_for_slow_frontend(
        self,
        connect_frontend: ConnectFrontend,
        operations_hub: OperationsHub,
    ) -> None:
        instance = fake_instance()
        link = FakeLink()
        operations_hub.connect(instance, link)
        async with connect_frontend() as frontend:
            await call(frontend, protocol.SUBSCRIBE, list_topic(FAKE_INSTANCE))
            (await link.next_request()).accept()
            operations_hub.add_operations(instance, operations(summary(1), full=True))
            await receive(frontend)
            # Without an await in between the notifications come faster than the server sends them.
            operations_hub.add_operations(instance, operations(summary(2, status="running"), dropped=2))
            operations_hub.add_operations(instance, operations(summary(2), summary(3), dropped=1))

            merged = await receive(frontend)
            await assert_nothing_more(frontend)

        assert merged["params"]["operations"] == operations(summary(2), summary(3), dropped=3)


@pytest.mark.usefixtures("fast_metrics")
class TestOperation:
    async def test_sends_final_state_of_finished_operation_and_keeps_it_for_next_frontend(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=[ping]) as fidem,
            connect_frontend() as first,
            connect_frontend() as second,
        ):
            await wait_for_registry(one_instance(fidem, pid=1))
            await fidem.handle(Ping())
            topic = operation_topic(instance_id(1), connected_at(registry, instance_id(1)))
            first_reply = await call(first, protocol.SUBSCRIBE, topic)
            final = await receive(first)
            second_reply = await call(second, protocol.SUBSCRIBE, topic)
            kept = await receive(second)
            await assert_nothing_more(first)

        assert (first_reply, second_reply) == (result(None), result(None))
        assert final["method"] == protocol.OPERATION
        assert final["params"]["operation"]["full"]
        assert final["params"]["operation"]["operation"]["status"] == "succeeded"
        assert final["params"]["operation"]["steps"][0]["index"] == 0
        assert kept == final

    async def test_sends_state_changes_and_final_status_then_nothing(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        running = summary(1, status="running")
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            topic = operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
            await request(frontend, protocol.SUBSCRIBE, topic)
            request_id, params = await receive_request(client, SUBSCRIBE)
            await answer(client, request_id)
            await send_operation(client, operation_state(running, step(0, duration=None), full=True))
            reply = await receive(frontend)
            full = await receive(frontend)
            await send_operation(client, operation_state(running, step(1)))
            change = await receive(frontend)
            await send_operation(client, operation_state(summary(1), step(0)))
            final = await receive(frontend)
            unsubscribed = await call(frontend, protocol.UNSUBSCRIBE, topic, request_id=2)
            # The agent ended the subscription itself, so the next request of the server is another one.
            await call(frontend, protocol.SUBSCRIBE, list_topic(FAKE_INSTANCE), request_id=3)
            _, next_params = await receive_request(client, SUBSCRIBE)

        assert params == {"topic": {"kind": "operation", "id": 1}}
        assert reply == result(None)
        assert [notification["params"]["operation"]["full"] for notification in (full, change, final)] == [
            True,
            False,
            False,
        ]
        assert change["params"]["operation"]["steps"] == [step(1)]
        assert final["params"]["operation"]["operation"]["status"] == "succeeded"
        assert unsubscribed == result(None, request_id=2)
        assert next_params == {"topic": {"kind": "operations"}}

    async def test_answers_unknown_instance_other_connection_and_unknown_operation(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
    ) -> None:
        async with run_agent(pid=1) as fidem, connect_frontend() as frontend:
            await wait_for_registry(one_instance(fidem, pid=1))
            current = connected_at(registry, instance_id(1))
            unknown_instance = await call(frontend, protocol.SUBSCRIBE, operation_topic("unknown:1", current))
            other_connection = await call(frontend, protocol.SUBSCRIBE, operation_topic(instance_id(1), "x"))
            unknown_operation = await call(frontend, protocol.SUBSCRIBE, operation_topic(instance_id(1), current, 99))

        assert unknown_instance == error(protocol.INSTANCE_NOT_FOUND, "Instance not found")
        assert other_connection == error(protocol.OPERATION_NOT_FOUND, "Operation not found")
        assert unknown_operation == error(protocol.OPERATION_NOT_FOUND, "Operation not found")

    async def test_answers_internal_error_to_other_error_of_agent(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            await request(
                frontend, protocol.SUBSCRIBE, operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
            )
            request_id, _ = await receive_request(client, SUBSCRIBE)
            await refuse(client, request_id, INVALID_PARAMS, "Invalid params")

            reply = await receive(frontend)

        assert reply == error(protocol.INTERNAL_ERROR, "Internal error: the agent answered -32602 Invalid params")

    @pytest.mark.parametrize(
        argnames="operations_hub",
        argvalues=[OperationsHub(subscribe_timeout=timedelta(seconds=0.1))],
        ids=["short"],
    )
    async def test_answers_internal_error_when_agent_is_late_and_unsubscribes_after_late_answer(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            topic = operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
            await request(frontend, protocol.SUBSCRIBE, topic)
            request_id, _ = await receive_request(client, SUBSCRIBE)
            reply = await receive(frontend)
            await answer(client, request_id)
            _, unsubscription = await receive_request(client, UNSUBSCRIBE)

        assert reply == error(protocol.INTERNAL_ERROR, "Internal error: no answer of the agent in 0.1 s")
        assert unsubscription == {"topic": {"kind": "operation", "id": 1}}

    async def test_answers_other_requests_while_it_waits_for_agent(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            await request(
                frontend, protocol.SUBSCRIBE, operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
            )
            await receive_request(client, SUBSCRIBE)

            reply = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"}, request_id=2)

        assert reply == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found", request_id=2)

    async def test_unsubscribes_after_subscription_that_waits_for_agent(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            topic = operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
            await request(frontend, protocol.SUBSCRIBE, topic)
            await request(frontend, protocol.UNSUBSCRIBE, topic, request_id=2)
            request_id, _ = await receive_request(client, SUBSCRIBE)
            await answer(client, request_id)
            await send_operation(client, operation_state(summary(1, status="running"), step(0), full=True))
            messages = [await receive(frontend)]
            while messages[-1].get("id") != 2:
                messages.append(await receive(frontend))
            _, unsubscription = await receive_request(client, UNSUBSCRIBE)
            await assert_nothing_more(frontend)

        assert messages[0] == result(None)
        assert unsubscription == {"topic": {"kind": "operation", "id": 1}}

    async def test_answers_instance_not_found_when_agent_leaves_while_frontend_waits(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_frontend() as frontend:
            async with connect_client() as client:
                await join(client, hello_params())
                await request(
                    frontend, protocol.SUBSCRIBE, operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
                )
                await receive_request(client, SUBSCRIBE)

            reply = await receive(frontend)

        assert reply == error(protocol.INSTANCE_NOT_FOUND, "Instance not found")

    async def test_ends_operation_with_connection_without_notification(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with connect_frontend() as frontend:
            async with connect_client() as client:
                await join(client, hello_params())
                topic = operation_topic(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
                await request(frontend, protocol.SUBSCRIBE, topic)
                request_id, _ = await receive_request(client, SUBSCRIBE)
                await answer(client, request_id)
                await send_operation(client, operation_state(summary(1, status="running"), step(0), full=True))
                await receive(frontend)
                await receive(frontend)
            await wait_for_registry(protocol.Registry(applications=[]))

            unsubscribed = await call(frontend, protocol.UNSUBSCRIBE, topic, request_id=2)
            await assert_nothing_more(frontend)

        assert unsubscribed == result(None, request_id=2)
