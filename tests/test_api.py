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
from fidem_dashboard.registry import Registry, RegistryListener
from tests.agents import manifest_hash, manifest_of, one_instance, receive, send, snapshot, wait_closed
from tests.conftest import ConnectFrontend, RunAgent, WaitForRegistry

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
                {"topic": {"kind": "metrics"}},
                "Invalid enum value 'metrics' - at `$.topic.kind`",
                id="unknown-topic",
            ),
            pytest.param(protocol.UNSUBSCRIBE, {}, "Object missing required field `topic`", id="no-topic"),
            pytest.param(protocol.GET_MANIFEST, {}, "Object missing required field `hash`", id="no-hash"),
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
