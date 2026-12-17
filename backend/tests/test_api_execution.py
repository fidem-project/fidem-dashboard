"""The method `execute` of the frontend channel: a real agent, and a fake one for the lost and the unexpected answers."""

from asyncio import Event, timeout
from dataclasses import dataclass, field
from logging import INFO
from typing import Any, Final

import pytest
from fidem import (
    Command,
    ExternalReadEffect,
    Query,
    QueryEffectful,
    command,
    command_handler,
    effect,
    effect_handler,
    guard,
    guard_input,
    instance,
    query,
    query_handler,
)
from fidem.ext.dashboard import protocol as agent_protocol
from fidem.ext.dashboard.protocol import EXECUTE, INVALID_PARAMS, METHOD_NOT_FOUND
from websockets.asyncio.client import ClientConnection
from websockets.frames import CloseCode

from fidem_dashboard import protocol
from fidem_dashboard.registry import Registry
from tests.agents import (
    FAKE_INSTANCE,
    answer,
    connected_at,
    hello_params,
    instance_id,
    join,
    one_instance,
    ping,
    receive,
    receive_request,
    refuse,
    send,
    wait_closed,
)
from tests.conftest import ConnectClient, ConnectFrontend, RunAgent, WaitForRegistry
from tests.frontends import call, error, operation_topic, request, result

SECRET: Final = "alice-token"
PING_RESULT: Final = {"result": "pong", "result_error": None, "message_id": "message-1", "operation": 1}


@guard_input("token")
@dataclass(frozen=True, slots=True)
class Token:
    raw: str


@dataclass(frozen=True, slots=True)
class User:
    name: str


class WrongTokenError(Exception):
    pass


@guard
def current_user(token: Token) -> User:
    if token.raw != SECRET:
        raise WrongTokenError("the token is wrong")
    return User("alice")


@command("greet")
@dataclass(frozen=True, slots=True)
class Greet(Command[str]):
    greeting: str


@command_handler
def greet(user: User, command: Greet) -> str:
    return f"{command.greeting}, {user.name}"


@dataclass(frozen=True, slots=True)
class Gate:
    """Holds the query `wait` until the test opens it."""

    entered: Event = field(default_factory=Event)
    opened: Event = field(default_factory=Event)


@effect("pass_gate")
@dataclass(frozen=True, slots=True)
class PassGateEffect(ExternalReadEffect[None]):
    pass


@effect_handler
async def handle_pass_gate(gate: Gate, effect: PassGateEffect) -> None:
    gate.entered.set()
    await gate.opened.wait()


@query("wait")
@dataclass(frozen=True, slots=True)
class Wait(Query[str]):
    pass


@query_handler
def wait(query: Wait) -> QueryEffectful[str]:
    yield from PassGateEffect()
    return "passed"


DEFINITIONS: Final = (ping, Token, current_user, greet)


def execute_params(
    instance: str,
    connected_at: str,
    name: str = "ping",
    *,
    message: object = None,
    inputs: object = None,
    **optional: object,
) -> Any:
    """The params of `execute`, by default of a query without fields and inputs."""
    return {
        "instance": instance,
        "connected_at": connected_at,
        "execute": {"name": name, "version": 1, "message": message or {}, "inputs": inputs or {}, **optional},
    }


async def start_ping(
    frontend: ClientConnection,
    agent: ClientConnection,
    registry: Registry,
    *,
    request_id: int = 1,
) -> int:
    """Executes `ping` on the fake agent, returns the id of the request the agent has to answer."""
    params = execute_params(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
    await request(frontend, protocol.EXECUTE, params, request_id=request_id)
    agent_request_id, _ = await receive_request(agent, EXECUTE)
    return agent_request_id


@pytest.fixture
def execution_log(caplog: pytest.LogCaptureFixture) -> pytest.LogCaptureFixture:
    """The log of the server only: the agent in the same process writes its own."""
    caplog.set_level(INFO, logger="fidem_dashboard")
    return caplog


def executions(log: pytest.LogCaptureFixture) -> list[str]:
    return [record.getMessage() for record in log.records if record.name == "fidem_dashboard.execution"]


def logged(name: str, instance: str, message_id: str | None, outcome: str) -> str:
    return f"Execution of {name!r} version 1 on instance {instance!r}, message id {message_id}: {outcome}"


class TestAgent:
    async def test_returns_result_with_number_of_operation_in_feed(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=DEFINITIONS, allow_execute=True) as fidem,
            connect_frontend() as frontend,
        ):
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=True))
            connection = connected_at(registry, instance_id(1))
            params = execute_params(
                instance_id(1),
                connection,
                "greet",
                message={"greeting": "Hello"},
                inputs={"token": {"raw": SECRET}},
            )
            reply = await call(frontend, protocol.EXECUTE, params)
            topic = operation_topic(instance_id(1), connection, reply["result"]["operation"])
            await call(frontend, protocol.SUBSCRIBE, topic, request_id=2)
            operation = (await receive(frontend))["params"]["operation"]["operation"]

        assert (reply["result"]["result"], reply["result"]["result_error"]) == ("Hello, alice", None)
        assert (operation["name"], operation["status"]) == ("greet", "succeeded")
        assert operation["message_id"] == reply["result"]["message_id"]
        assert executions(execution_log) == [
            logged("greet", instance_id(1), operation["message_id"], "succeeded"),
        ]

    async def test_answers_failure_of_operation_without_its_text_in_log(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=DEFINITIONS, allow_execute=True) as fidem,
            connect_frontend() as frontend,
        ):
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=True))
            params = execute_params(
                instance_id(1),
                connected_at(registry, instance_id(1)),
                "greet",
                message={"greeting": "Hello"},
                inputs={"token": {"raw": "wrong"}},
            )
            reply = await call(frontend, protocol.EXECUTE, params)

        failure = reply["error"]["data"]
        error_type = "tests.test_api_execution.WrongTokenError"
        assert reply["error"]["code"] == protocol.OPERATION_FAILED
        assert (failure["type"], failure["message"], failure["operation"]) == (error_type, "the token is wrong", 1)
        assert executions(execution_log) == [
            logged("greet", instance_id(1), failure["message_id"], f"failed with {error_type}"),
        ]

    async def test_answers_request_the_agent_refuses(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=DEFINITIONS, allow_execute=True) as fidem,
            connect_frontend() as frontend,
        ):
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=True))
            connection = connected_at(registry, instance_id(1))
            unknown = await call(frontend, protocol.EXECUTE, execute_params(instance_id(1), connection, "unknown"))
            invalid = await call(
                frontend,
                protocol.EXECUTE,
                execute_params(instance_id(1), connection, "greet", message={"greeting": "Hello"}),
            )

        assert unknown == error(protocol.MESSAGE_NOT_FOUND, "Message not found")
        assert invalid == error(INVALID_PARAMS, "Invalid params: missing inputs: token")
        assert executions(execution_log) == [
            logged("unknown", instance_id(1), None, "refused with the error -32004"),
            logged("greet", instance_id(1), None, "refused with the error -32602"),
        ]

    async def test_answers_agent_that_does_not_allow_execution(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
    ) -> None:
        async with run_agent(pid=1, definitions=DEFINITIONS) as fidem, connect_frontend() as frontend:
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=False))
            params = execute_params(instance_id(1), connected_at(registry, instance_id(1)))
            reply = await call(frontend, protocol.EXECUTE, params)

        assert reply == error(protocol.EXECUTION_NOT_ALLOWED, "Execution not allowed")

    async def test_refuses_too_long_request_and_keeps_agent_connected(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
    ) -> None:
        async with (
            run_agent(pid=1, definitions=DEFINITIONS, allow_execute=True) as fidem,
            connect_frontend() as frontend,
        ):
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=True))
            connection = connected_at(registry, instance_id(1))

            async def greet_with(length: int) -> Any:
                params = execute_params(
                    instance_id(1),
                    connection,
                    "greet",
                    message={"greeting": "x" * length},
                    inputs={"token": {"raw": SECRET}},
                )
                return await call(frontend, protocol.EXECUTE, params)

            too_long = await greet_with(1024 * 1024)
            # The rest of the request is shorter than 1 KiB, so this one is near the limit of the agent.
            longest = await greet_with(1023 * 1024)

        assert too_long["error"]["code"] == INVALID_PARAMS
        assert too_long["error"]["message"].endswith("bytes, longer than 1048576")
        assert longest["result"]["operation"] == 1


class TestInstance:
    async def test_answers_unknown_instance_and_other_connection_without_request_to_agent(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            connection = connected_at(registry, FAKE_INSTANCE)
            unknown_instance = await call(frontend, protocol.EXECUTE, execute_params("unknown:1", connection))
            other_connection = await call(frontend, protocol.EXECUTE, execute_params(FAKE_INSTANCE, "x"))
            first = execute_params(FAKE_INSTANCE, connection, "first", idempotency_key="key-1")
            await request(frontend, protocol.EXECUTE, first)
            _, params = await receive_request(client, EXECUTE)

        assert unknown_instance == error(protocol.INSTANCE_NOT_FOUND, "Instance not found")
        assert other_connection == error(protocol.INSTANCE_NOT_FOUND, "Instance not found")
        assert params == {"name": "first", "version": 1, "message": {}, "inputs": {}, "idempotency_key": "key-1"}

    async def test_answers_unknown_outcome_when_agent_leaves(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        async with connect_frontend() as frontend:
            async with connect_client() as client:
                await join(client, hello_params())
                await start_ping(frontend, client, registry)

            reply = await receive(frontend)

        assert reply["error"]["code"] == protocol.EXECUTION_OUTCOME_UNKNOWN
        assert executions(execution_log) == [
            logged("ping", FAKE_INSTANCE, None, "the instance disconnected, the outcome is unknown"),
        ]

    async def test_answers_unknown_outcome_when_new_connection_replaces_instance(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as old, connect_client() as new, connect_frontend() as frontend:
            await join(old, hello_params())
            await start_ping(frontend, old, registry)
            await join(new, hello_params())
            lost = await receive(frontend)

            # The end of the old connection leaves the new one to the executor.
            request_id = await start_ping(frontend, new, registry, request_id=2)
            await answer(new, request_id, PING_RESULT)
            executed = await receive(frontend)

        assert lost["error"]["code"] == protocol.EXECUTION_OUTCOME_UNKNOWN
        assert executed == result(PING_RESULT, request_id=2)


class TestWaiting:
    async def test_answers_other_requests_and_executions_meanwhile(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            first_id = await start_ping(frontend, client, registry)
            manifest_reply = await call(frontend, protocol.GET_MANIFEST, {"hash": "unknown"}, request_id=2)
            second_id = await start_ping(frontend, client, registry, request_id=3)
            await answer(client, second_id, PING_RESULT)
            second = await receive(frontend)
            await answer(client, first_id, PING_RESULT)
            first = await receive(frontend)

        assert manifest_reply == error(protocol.MANIFEST_NOT_FOUND, "Manifest not found", request_id=2)
        assert second == result(PING_RESULT, request_id=3)
        assert first == result(PING_RESULT)

    @pytest.mark.usefixtures("fast_metrics")
    async def test_finishes_operation_and_keeps_agent_after_frontend_left(
        self,
        run_agent: RunAgent,
        connect_frontend: ConnectFrontend,
        wait_for_registry: WaitForRegistry,
        registry: Registry,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        gate = Gate()
        async with (
            run_agent(pid=1, definitions=[wait, handle_pass_gate, instance(gate)], allow_execute=True) as fidem,
            connect_frontend() as watcher,
        ):
            await wait_for_registry(one_instance(fidem, pid=1, allow_execute=True))
            connection = connected_at(registry, instance_id(1))
            async with connect_frontend() as frontend:
                await request(frontend, protocol.EXECUTE, execute_params(instance_id(1), connection, "wait"))
                async with timeout(5):
                    await gate.entered.wait()
            await call(watcher, protocol.SUBSCRIBE, operation_topic(instance_id(1), connection))
            running = (await receive(watcher))["params"]["operation"]["operation"]
            gate.opened.set()
            operation = running
            while operation["status"] == "running":
                operation = (await receive(watcher))["params"]["operation"]["operation"]

            assert connected_at(registry, instance_id(1)) == connection

        assert running["status"] == "running"
        assert operation["status"] == "succeeded"
        assert executions(execution_log) == [
            logged("wait", instance_id(1), operation["message_id"], "succeeded"),
        ]

    async def test_sends_request_of_frontend_that_leaves_at_once(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
    ) -> None:
        async with connect_client() as client:
            await join(client, hello_params())
            async with connect_frontend() as frontend:
                params = execute_params(FAKE_INSTANCE, connected_at(registry, FAKE_INSTANCE))
                await request(frontend, protocol.EXECUTE, params)

            _, sent = await receive_request(client, EXECUTE)

        assert sent == params["execute"]


class TestLog:
    async def test_keeps_name_with_line_break_in_one_line(
        self,
        connect_frontend: ConnectFrontend,
        execution_log: pytest.LogCaptureFixture,
    ) -> None:
        async with connect_frontend() as frontend:
            await call(frontend, protocol.EXECUTE, execute_params("unknown:1", "x", "ping\nfake line"))

        [line] = executions(execution_log)
        assert "\n" not in line


class TestAnswer:
    @pytest.mark.parametrize(
        argnames=("code", "message", "expected"),
        argvalues=[
            pytest.param(
                METHOD_NOT_FOUND,
                "Method not found",
                error(protocol.EXECUTION_NOT_ALLOWED, "Execution not allowed"),
                id="agent-without-execute",
            ),
            pytest.param(
                agent_protocol.INTERNAL_ERROR,
                "Internal error",
                error(protocol.INTERNAL_ERROR, "Internal error"),
                id="internal-error",
            ),
            pytest.param(
                agent_protocol.OPERATION_NOT_FOUND,
                "Operation not found",
                error(protocol.INTERNAL_ERROR, "Internal error: the agent answered -32001 Operation not found"),
                id="unexpected-code",
            ),
        ],
    )
    async def test_gives_error_of_agent_code_of_frontend_channel(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        code: int,
        message: str,
        expected: object,
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            request_id = await start_ping(frontend, client, registry)
            await refuse(client, request_id, code, message)

            reply = await receive(frontend)

        assert reply == expected

    @pytest.mark.parametrize(
        argnames="reply",
        argvalues=[
            pytest.param({"result": None}, id="result"),
            pytest.param(
                {"error": {"code": agent_protocol.OPERATION_FAILED, "message": "Operation failed"}},
                id="failure-without-data",
            ),
        ],
    )
    async def test_closes_connection_on_invalid_answer_and_answers_unknown_outcome(
        self,
        connect_client: ConnectClient,
        connect_frontend: ConnectFrontend,
        registry: Registry,
        reply: dict[str, object],
    ) -> None:
        async with connect_client() as client, connect_frontend() as frontend:
            await join(client, hello_params())
            request_id = await start_ping(frontend, client, registry)
            await send(client, {"jsonrpc": "2.0", "id": request_id, **reply})

            closed = await wait_closed(client)
            lost = await receive(frontend)

        assert closed == (CloseCode.PROTOCOL_ERROR, "")
        assert lost["error"]["code"] == protocol.EXECUTION_OUTCOME_UNKNOWN
