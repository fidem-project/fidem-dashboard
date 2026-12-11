from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from logging import WARNING

import pytest
from fidem.ext.dashboard.protocol import (
    GET_MANIFEST,
    INVALID_PARAMS,
    METHOD_NOT_FOUND,
    OPERATION,
    OPERATIONS,
    SUBPROTOCOL,
)
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import InvalidStatus
from websockets.frames import CloseCode

from fidem_dashboard.agent import AgentTimeouts
from fidem_dashboard.registry import Registry
from tests.agents import (
    FAKE_INSTANCE,
    hello_params,
    instance_id,
    join,
    manifest_hash,
    metrics,
    one_instance,
    operation_state,
    operations,
    receive,
    send,
    send_hello,
    send_metrics,
    send_operation,
    send_operations,
    snapshot,
    step,
    summary,
    wait_closed,
)
from tests.conftest import ConnectClient, RunAgent, WaitForMetrics, WaitForRegistry

METHOD_NOT_FOUND_REPLY = {
    "jsonrpc": "2.0",
    "id": "a",
    "error": {"code": METHOD_NOT_FOUND, "message": "Method not found"},
}


def rejected(request_id: int | None, reason: str) -> object:
    """The answer to a rejected hello and the close of the connection that follows it."""
    error = {"code": INVALID_PARAMS, "message": f"Invalid params: {reason}"}
    return {"jsonrpc": "2.0", "id": request_id, "error": error}, (CloseCode.PROTOCOL_ERROR, "")


async def receive_rejection(client: ClientConnection) -> object:
    return await receive(client), await wait_closed(client)


class TestConnection:
    async def test_adds_agent_under_its_application_version_and_role(
        self,
        run_agent: RunAgent,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with run_agent(pid=1) as fidem:
            await wait_for_registry(one_instance(fidem, pid=1))

    async def test_marks_connection_time_in_utc(
        self,
        run_agent: RunAgent,
        registry: Registry,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with run_agent(pid=1) as fidem:
            await wait_for_registry(one_instance(fidem, pid=1))
            [application] = registry.snapshot()["applications"]

        connected_at = application["versions"][0]["roles"][0]["manifests"][0]["instances"][0]["connected_at"]
        assert datetime.fromisoformat(connected_at).utcoffset() == timedelta(0)

    async def test_rejects_wrong_token_with_403(self, connect_client: ConnectClient) -> None:
        with pytest.raises(InvalidStatus) as rejection:
            async with connect_client(token="wrong"):
                pass

        assert rejection.value.response.status_code == HTTPStatus.FORBIDDEN

    async def test_accepts_other_subprotocol_without_subprotocol(
        self,
        connect_client: ConnectClient,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        async with connect_client(subprotocol="fidem-dashboard.2") as client:
            accepted = client.subprotocol
            port = client.local_address[1]

        assert accepted is None
        assert (
            "fidem_dashboard.agent",
            WARNING,
            f"The agent from 127.0.0.1:{port} offered subprotocols ['fidem-dashboard.2'] instead of {SUBPROTOCOL}",
        ) in caplog.record_tuples


class TestManifest:
    async def test_asks_for_unknown_manifest(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await send_hello(client, hello_params())

            request = await receive(client)

        assert request == {"jsonrpc": "2.0", "id": 1, "method": GET_MANIFEST}

    @pytest.mark.parametrize(
        argnames="version",
        argvalues=[
            pytest.param("1.0.0", id="same-version"),
            pytest.param("2.0.0", id="other-version"),
        ],
    )
    async def test_does_not_ask_again_for_known_manifest(
        self,
        run_agent: RunAgent,
        connect_client: ConnectClient,
        wait_for_registry: WaitForRegistry,
        version: str,
    ) -> None:
        async with run_agent(pid=1) as fidem, connect_client() as client:
            await wait_for_registry(one_instance(fidem, pid=1))
            await send_hello(client, hello_params(version=version, manifest_hash=manifest_hash(fidem)))

            reply = await receive(client)

        assert reply == {"jsonrpc": "2.0", "id": 1, "result": None}


class TestRejectedHello:
    async def test_rejects_invalid_params(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await send_hello(client, {**hello_params(), "role": 1}, request_id=7)

            rejection = await receive_rejection(client)

        assert rejection == rejected(7, "hello: Expected `str`, got `int` - at `$.role`")

    @pytest.mark.parametrize(
        argnames=("answer", "reason"),
        argvalues=[
            pytest.param(
                {"result": {"commands": 1}},
                "manifest: Expected `array`, got `int` - at `$.commands`",
                id="invalid-manifest",
            ),
            pytest.param(
                {"error": {"code": -32603, "message": "Internal error"}},
                "get_manifest failed: {'code': -32603, 'message': 'Internal error'}",
                id="error",
            ),
        ],
    )
    async def test_rejects_answer_without_valid_manifest(
        self,
        connect_client: ConnectClient,
        answer: dict[str, object],
        reason: str,
    ) -> None:
        async with connect_client() as client:
            await send_hello(client, hello_params())
            request = await receive(client)
            await send(client, {"jsonrpc": "2.0", "id": request["id"], **answer})

            rejection = await receive_rejection(client)

        assert rejection == rejected(1, reason)

    @pytest.mark.parametrize(
        argnames="agent_timeouts", argvalues=[AgentTimeouts(hello=timedelta(seconds=0.1))], ids=["short"]
    )
    async def test_rejects_missing_hello(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            rejection = await receive_rejection(client)

        assert rejection == rejected(None, "no hello in 0.1 s")

    @pytest.mark.parametrize(
        argnames="agent_timeouts", argvalues=[AgentTimeouts(manifest=timedelta(seconds=0.1))], ids=["short"]
    )
    async def test_rejects_missing_manifest(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await send_hello(client, hello_params())
            await receive(client)

            rejection = await receive_rejection(client)

        assert rejection == rejected(1, "no manifest in 0.1 s")

    async def test_does_not_add_rejected_agent(self, connect_client: ConnectClient, registry: Registry) -> None:
        async with connect_client() as client:
            await send_hello(client, {**hello_params(), "role": 1})
            await wait_closed(client)

        assert registry.snapshot() == snapshot()


class TestMessages:
    @pytest.mark.parametrize(
        argnames="message",
        argvalues=[
            pytest.param('{"jsonrpc": "2.0", "method": "progress"}', id="notification"),
            pytest.param('{"jsonrpc": "2.0", "method": "metrics", "params": {}}', id="metrics"),
            pytest.param('{"jsonrpc": "2.0", "id": 1, "method": "ping"}', id="other-request"),
            pytest.param("not json", id="not-json"),
            pytest.param("[]", id="not-json-rpc"),
        ],
    )
    async def test_closes_connection_when_first_message_is_not_hello(
        self,
        connect_client: ConnectClient,
        message: str,
    ) -> None:
        async with connect_client() as client:
            await client.send(message)

            closed = await wait_closed(client)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")

    @pytest.mark.parametrize(
        argnames="message",
        argvalues=[
            pytest.param({"jsonrpc": "2.0", "id": 2, "method": "hello", "params": hello_params()}, id="hello"),
            pytest.param({"jsonrpc": "2.0", "id": 5, "result": None}, id="response"),
            pytest.param(
                {"jsonrpc": "2.0", "id": 5, "error": {"code": INVALID_PARAMS, "message": "Invalid params"}},
                id="error",
            ),
            pytest.param({"jsonrpc": "1.0", "id": 2, "method": "ping"}, id="other-json-rpc"),
            pytest.param({"jsonrpc": "2.0", "method": OPERATIONS, "params": {"full": True}}, id="invalid-operations"),
            pytest.param({"jsonrpc": "2.0", "method": OPERATION, "params": None}, id="invalid-operation"),
        ],
    )
    async def test_closes_connection_on_unexpected_message(
        self,
        connect_client: ConnectClient,
        message: object,
    ) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            await send(client, message)

            closed = await wait_closed(client)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")

    async def test_answers_unknown_method_and_skips_unknown_notification(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            await send(client, {"jsonrpc": "2.0", "method": "progress"})
            await send(client, {"jsonrpc": "2.0", "id": "a", "method": "ping"})

            reply = await receive(client)

        assert reply == METHOD_NOT_FOUND_REPLY

    async def test_skips_operations_of_topic_without_subscription(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            await send_operations(client, operations(summary(1), full=True))
            await send_operation(client, operation_state(summary(1), step(0), full=True))
            await send(client, {"jsonrpc": "2.0", "id": "a", "method": "ping"})

            reply = await receive(client)

        assert reply == METHOD_NOT_FOUND_REPLY

    async def test_answers_unknown_method_while_it_waits_for_manifest(self, connect_client: ConnectClient) -> None:
        async with connect_client() as client:
            await send_hello(client, hello_params())
            await receive(client)
            await send(client, {"jsonrpc": "2.0", "id": "a", "method": "ping"})

            reply = await receive(client)

        assert reply == METHOD_NOT_FOUND_REPLY


class TestMetrics:
    async def test_adds_snapshots_with_time_of_receipt_in_utc(
        self,
        connect_client: ConnectClient,
        wait_for_metrics: WaitForMetrics,
    ) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            await send_metrics(client, metrics(1, full=True))
            await send_metrics(client, metrics(2))

            window = await wait_for_metrics(FAKE_INSTANCE, 2)

        assert [snapshot["metrics"] for snapshot in window] == [metrics(1, full=True), metrics(2)]
        assert all(datetime.fromisoformat(snapshot["received_at"]).tzinfo == UTC for snapshot in window)

    @pytest.mark.parametrize(
        argnames="params",
        argvalues=[
            pytest.param({"uptime": 1.0}, id="invalid"),
            pytest.param(metrics(1), id="first-not-full"),
        ],
    )
    async def test_closes_connection_on_snapshot_the_window_cannot_start_with(
        self,
        connect_client: ConnectClient,
        registry: Registry,
        params: object,
    ) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            await send_metrics(client, params)

            closed = await wait_closed(client)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")
        assert registry.metrics_window(FAKE_INSTANCE) is None

    async def test_closes_connection_on_metrics_while_it_waits_for_manifest(
        self,
        connect_client: ConnectClient,
    ) -> None:
        async with connect_client() as client:
            await send_hello(client, hello_params())
            await receive(client)
            await send_metrics(client, metrics(1, full=True))

            closed = await wait_closed(client)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")


class TestReplacement:
    async def test_closes_old_connection_with_code_4000(
        self,
        connect_client: ConnectClient,
        run_agent: RunAgent,
    ) -> None:
        async with connect_client() as old:
            await join(old, hello_params(instance=instance_id(1)))

            async with run_agent(pid=1):
                closed = await wait_closed(old)

        assert closed == (4000, "replaced by a new connection")

    async def test_moves_instance_to_role_of_new_connection(
        self,
        connect_client: ConnectClient,
        run_agent: RunAgent,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with connect_client() as old:
            await join(old, hello_params(instance=instance_id(1), role="worker"))

            async with run_agent(pid=1) as fidem:
                await wait_for_registry(one_instance(fidem, pid=1))
