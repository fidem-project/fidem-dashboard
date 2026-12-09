from asyncio import Event, timeout
from http import HTTPStatus
from json import loads
from logging import WARNING
from typing import Any

import pytest
from fidem import Fidem
from fidem.ext.dashboard.protocol import INVALID_PARAMS, METHOD_NOT_FOUND
from msgspec.json import encode
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import InvalidStatus
from websockets.frames import CloseCode

from fidem_dashboard import protocol
from fidem_dashboard.registry import MetricsListener, Registry, RegistryListener
from tests.agents import (
    EMPTY_MANIFEST,
    FAKE_INSTANCE,
    Ping,
    fake_instance,
    hello_params,
    instance_id,
    instance_metrics,
    join,
    manifest_hash,
    manifest_of,
    metrics,
    one_instance,
    operation,
    ping,
    receive,
    received_at,
    send,
    snapshot,
    wait_closed,
)
from tests.conftest import ConnectClient, ConnectFrontend, RunAgent, WaitForMetrics, WaitForRegistry

REGISTRY_TOPIC = {"topic": {"kind": "registry"}}


async def call(client: ClientConnection, method: str, params: object = None, *, request_id: int = 1) -> Any:
    """Sends a request and returns the next message, which is its answer when no notification comes in between."""
    request: dict[str, object] = {"jsonrpc": "2.0", "id": request_id, "method": method}
    if params is not None:
        request["params"] = params
    await send(client, request)
    return await receive(client)


def result(value: object, *, request_id: int = 1) -> object:
    return {"jsonrpc": "2.0", "id": request_id, "result": value}


def error(code: int, message: str) -> object:
    return {"jsonrpc": "2.0", "id": 1, "error": {"code": code, "message": message}}


def notification(registry: protocol.Registry) -> object:
    return {"jsonrpc": "2.0", "method": protocol.REGISTRY, "params": registry}


def metrics_topic(instance: str) -> object:
    return {"topic": {"kind": "metrics", "instance": instance}}


def metrics_notification(snapshot: protocol.InstanceMetrics) -> object:
    return {"jsonrpc": "2.0", "method": protocol.METRICS, "params": snapshot}


def manifest_json(fidem: Fidem) -> object:
    """The manifest of the agent of this `Fidem` as the frontend receives it."""
    return loads(encode(manifest_of(fidem)))


async def subscribe(client: ClientConnection) -> object:
    """Subscribes to the registry and returns the first snapshot."""
    assert await call(client, protocol.SUBSCRIBE, REGISTRY_TOPIC) == result(None)
    return await receive(client)


class TestOrigin:
    @pytest.mark.parametrize(argnames="own", argvalues=[True, False], ids=["own-origin", "no-origin"])
    async def test_accepts_own_origin_and_no_origin(
        self,
        connect_frontend: ConnectFrontend,
        server_url: str,
        own: bool,
    ) -> None:
        async with connect_frontend(origin=server_url if own else None) as frontend:
            first = await subscribe(frontend)

        assert first == notification(snapshot())

    @pytest.mark.parametrize(
        argnames="origin",
        argvalues=[
            pytest.param("http://example.com", id="other-host"),
            pytest.param("http://127.0.0.1:1", id="other-port"),
            pytest.param("null", id="null"),
        ],
    )
    async def test_rejects_foreign_origin_with_403(
        self,
        connect_frontend: ConnectFrontend,
        caplog: pytest.LogCaptureFixture,
        origin: str,
    ) -> None:
        with pytest.raises(InvalidStatus) as rejection:
            async with connect_frontend(origin=origin):
                pass

        assert rejection.value.response.status_code == HTTPStatus.FORBIDDEN
        [record] = [record for record in caplog.records if record.name == "fidem_dashboard.api"]
        assert record.levelno == WARNING
        assert f"Origin {origin} does not match Host 127.0.0.1:" in record.getMessage()


class TestSubscription:
    async def test_sends_snapshot_right_after_result(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with run_agent(pid=1) as fidem, connect_frontend() as frontend:
            await wait_for_registry(one_instance(fidem, pid=1))

            first = await subscribe(frontend)

        assert first == notification(one_instance(fidem, pid=1))

    async def test_sends_snapshot_on_each_change(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
    ) -> None:
        async with connect_frontend() as frontend:
            empty = await subscribe(frontend)
            async with run_agent(pid=1) as fidem:
                connected = await receive(frontend)
            disconnected = await receive(frontend)

        assert [empty, connected, disconnected] == [
            notification(snapshot()),
            notification(one_instance(fidem, pid=1)),
            notification(snapshot()),
        ]

    async def test_sends_snapshot_again_on_repeated_subscription(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            await subscribe(frontend)

            reply = await call(frontend, protocol.SUBSCRIBE, REGISTRY_TOPIC, request_id=2)
            again = await receive(frontend)

        assert (reply, again) == (result(None, request_id=2), notification(snapshot()))

    async def test_sends_no_snapshot_after_unsubscription(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with connect_frontend() as frontend:
            await subscribe(frontend)
            unsubscribed = await call(frontend, protocol.UNSUBSCRIBE, REGISTRY_TOPIC)
            async with run_agent(pid=1) as fidem:
                await wait_for_registry(one_instance(fidem, pid=1))

            # Any answer after the change shows whether a snapshot came before it.
            next_message = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"})

        assert unsubscribed == result(None)
        assert next_message == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found")

    async def test_answers_unsubscription_without_subscription(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, protocol.UNSUBSCRIBE, REGISTRY_TOPIC)

        assert reply == result(None)

    async def test_unsubscribes_disconnected_frontend(
        self,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        subscribed: list[RegistryListener] = []
        unsubscribed = Event()
        subscribe_to_registry = registry.subscribe
        unsubscribe_from_registry = registry.unsubscribe

        def subscribe_spy(listener: RegistryListener) -> None:
            subscribed.append(listener)
            subscribe_to_registry(listener)

        def unsubscribe_spy(listener: RegistryListener) -> None:
            unsubscribe_from_registry(listener)
            if listener in subscribed:
                unsubscribed.set()

        monkeypatch.setattr(registry, "subscribe", subscribe_spy)
        monkeypatch.setattr(registry, "unsubscribe", unsubscribe_spy)

        async with connect_frontend() as frontend:
            await subscribe(frontend)

        async with timeout(5):
            await unsubscribed.wait()


class TestManifest:
    async def test_returns_manifest_by_hash_from_snapshot(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
    ) -> None:
        async with run_agent(pid=1) as fidem, connect_frontend() as frontend:
            await wait_for_registry(one_instance(fidem, pid=1))

            reply = await call(frontend, protocol.GET_MANIFEST, {"hash": manifest_hash(fidem)})

        assert reply == result(manifest_json(fidem))

    async def test_answers_unknown_hash_with_error(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"})

        assert reply == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found")


@pytest.mark.usefixtures("fast_metrics")
class TestMetrics:
    async def test_sends_full_current_state_then_new_snapshots(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_metrics: WaitForMetrics,
    ) -> None:
        async with run_agent(pid=1, definitions=[ping]) as fidem, connect_frontend() as frontend:
            await wait_for_metrics(instance_id(1), 2)
            reply = await call(frontend, protocol.SUBSCRIBE, metrics_topic(instance_id(1)))
            current = await receive(frontend)
            await fidem.handle(Ping())
            snapshots = [await receive(frontend)]
            while not snapshots[-1]["params"]["metrics"]["operations"]:
                snapshots.append(await receive(frontend))

        assert reply == result(None)
        assert (current["method"], current["params"]["instance"]) == (protocol.METRICS, instance_id(1))
        assert current["params"]["metrics"]["full"]
        assert [snapshot["params"]["metrics"]["full"] for snapshot in snapshots] == [False] * len(snapshots)
        [handled] = snapshots[-1]["params"]["metrics"]["operations"]
        assert (handled["name"], handled["kind"], handled["started"]) == ("ping", "query_handler", 1)

    async def test_sends_snapshots_of_instance_once_it_connects(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
    ) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, protocol.SUBSCRIBE, metrics_topic(instance_id(1)))
            async with run_agent(pid=1):
                first = await receive(frontend)

        assert reply == result(None)
        assert (first["params"]["instance"], first["params"]["metrics"]["full"]) == (instance_id(1), True)

    async def test_returns_window_that_starts_with_full_snapshot(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_metrics: WaitForMetrics,
    ) -> None:
        async with run_agent(pid=1), connect_frontend() as frontend:
            await wait_for_metrics(instance_id(1), 3)

            reply = await call(frontend, protocol.GET_METRICS, {"instance": instance_id(1)})

        window = reply["result"]
        assert [snapshot["metrics"]["full"] for snapshot in window] == [True] + [False] * (len(window) - 1)
        assert {snapshot["instance"] for snapshot in window} == {instance_id(1)}

    async def test_returns_empty_window_of_instance_without_snapshots(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())

            reply = await call(frontend, protocol.GET_METRICS, {"instance": FAKE_INSTANCE})

        assert reply == result([])

    async def test_answers_unknown_instance_with_error(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, protocol.GET_METRICS, {"instance": "unknown"})

        assert reply == error(protocol.INSTANCE_NOT_FOUND, "Instance not found")

    async def test_merges_snapshots_waiting_for_slow_frontend(
        self,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        instance = fake_instance()
        registry.add(instance, EMPTY_MANIFEST)
        async with connect_frontend() as frontend:
            await call(frontend, protocol.SUBSCRIBE, metrics_topic(FAKE_INSTANCE))
            # Without an await in between the snapshots come faster than the server sends them.
            registry.add_metrics(instance, metrics(1, operation("pay", 1), full=True), received_at=received_at(1))
            registry.add_metrics(
                instance, metrics(2, operation("cancel", 1), loop_lag_max=0.4), received_at=received_at(2)
            )
            registry.add_metrics(instance, metrics(3, operation("pay", 2)), received_at=received_at(3))

            merged = await receive(frontend)
            next_message = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"})

        assert merged == metrics_notification(
            instance_metrics(3, operation("pay", 2), operation("cancel", 1), full=True, loop_lag_max=0.4),
        )
        assert next_message == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found")

    async def test_sends_no_snapshot_after_unsubscription(
        self,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        instance = fake_instance()
        registry.add(instance, EMPTY_MANIFEST)
        async with connect_frontend() as frontend:
            await call(frontend, protocol.SUBSCRIBE, metrics_topic(FAKE_INSTANCE))
            unsubscribed = await call(frontend, protocol.UNSUBSCRIBE, metrics_topic(FAKE_INSTANCE), request_id=2)
            registry.add_metrics(instance, metrics(1, full=True), received_at=received_at(1))

            # Any answer after the snapshot shows whether a notification came before it.
            next_message = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"})

        assert unsubscribed == result(None, request_id=2)
        assert next_message == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found")

    async def test_unsubscribes_disconnected_frontend(
        self,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        unsubscribed = Event()
        unsubscribe_from_metrics = registry.unsubscribe_metrics

        def unsubscribe_spy(instance_id: str, listener: MetricsListener) -> None:
            unsubscribe_from_metrics(instance_id, listener)
            if instance_id == FAKE_INSTANCE:
                unsubscribed.set()

        monkeypatch.setattr(registry, "unsubscribe_metrics", unsubscribe_spy)

        async with connect_frontend() as frontend:
            await call(frontend, protocol.SUBSCRIBE, metrics_topic(FAKE_INSTANCE))

        async with timeout(5):
            await unsubscribed.wait()


class TestMessages:
    async def test_answers_unknown_method_and_keeps_connection(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, "ping")
            next_reply = await call(frontend, protocol.UNSUBSCRIBE, REGISTRY_TOPIC, request_id=2)

        assert reply == error(METHOD_NOT_FOUND, "Method not found")
        assert next_reply == result(None, request_id=2)

    @pytest.mark.parametrize(
        argnames=("method", "params", "reason"),
        argvalues=[
            pytest.param(protocol.SUBSCRIBE, None, "Expected `object`, got `null`", id="no-params"),
            pytest.param(
                protocol.SUBSCRIBE,
                {"topic": {"kind": "operations"}},
                "Invalid value 'operations' - at `$.topic.kind`",
                id="unknown-topic",
            ),
            pytest.param(
                protocol.SUBSCRIBE,
                {"topic": {"kind": "metrics"}},
                "Object missing required field `instance` - at `$.topic`",
                id="metrics-without-instance",
            ),
            pytest.param(protocol.UNSUBSCRIBE, {}, "Object missing required field `topic`", id="no-topic"),
            pytest.param(protocol.GET_MANIFEST, {}, "Object missing required field `hash`", id="no-hash"),
            pytest.param(protocol.GET_METRICS, {}, "Object missing required field `instance`", id="no-instance"),
        ],
    )
    async def test_answers_invalid_params_and_keeps_connection(
        self,
        connect_frontend: ConnectFrontend,
        method: str,
        params: object,
        reason: str,
    ) -> None:
        async with connect_frontend() as frontend:
            reply = await call(frontend, method, params)
            next_reply = await call(frontend, protocol.UNSUBSCRIBE, REGISTRY_TOPIC, request_id=2)

        assert reply == error(INVALID_PARAMS, f"Invalid params: {reason}")
        assert next_reply == result(None, request_id=2)

    async def test_skips_notification(self, connect_frontend: ConnectFrontend) -> None:
        async with connect_frontend() as frontend:
            await send(frontend, {"jsonrpc": "2.0", "method": "progress"})

            reply = await call(frontend, protocol.UNSUBSCRIBE, REGISTRY_TOPIC)

        assert reply == result(None)

    @pytest.mark.parametrize(
        argnames="message",
        argvalues=[
            pytest.param("not json", id="not-json"),
            pytest.param('[{"jsonrpc": "2.0", "id": 1, "method": "unsubscribe"}]', id="batch"),
            pytest.param('{"jsonrpc": "2.0", "id": 1, "result": null}', id="response"),
            pytest.param('{"jsonrpc": "1.0", "id": 1, "method": "unsubscribe"}', id="other-json-rpc"),
        ],
    )
    async def test_closes_connection_on_unexpected_message(
        self,
        connect_frontend: ConnectFrontend,
        message: str,
    ) -> None:
        async with connect_frontend() as frontend:
            await frontend.send(message)

            closed = await wait_closed(frontend)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")
