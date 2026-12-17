from asyncio import Event, create_task, timeout
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable, Collection, Iterator, Sequence
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from pathlib import Path
from socket import socket

import pytest
from fidem import Definition, Fidem, instance
from fidem.ext.dashboard import agent
from fidem.ext.dashboard.agent import DashboardAgent
from fidem.ext.dashboard.protocol import SUBPROTOCOL
from fidem.ext.msgspec import MsgspecSerializer
from httpx import AsyncClient
from websockets.asyncio.client import ClientConnection, connect
from websockets.typing import Origin, Subprotocol

from fidem_dashboard import protocol
from fidem_dashboard.agent import AgentTimeouts
from fidem_dashboard.app import create_app, create_server
from fidem_dashboard.operations import OperationsHub
from fidem_dashboard.registry import Registry
from tests.agents import APPLICATION, ROLE, TOKEN, VERSION

type RunAgent = Callable[..., AbstractAsyncContextManager[Fidem]]
type ConnectClient = Callable[..., AbstractAsyncContextManager[ClientConnection]]
type ConnectFrontend = Callable[..., AbstractAsyncContextManager[ClientConnection]]
type WaitForRegistry = Callable[[protocol.Registry], Awaitable[None]]
type WaitForMetrics = Callable[[str, int], Awaitable[Sequence[protocol.InstanceMetrics]]]


@pytest.fixture
def registry() -> Registry:
    return Registry()


@pytest.fixture
def operations_hub() -> OperationsHub:
    """The hub of the server, the tests of the timeout of a subscription parametrize it with a short one."""
    return OperationsHub()


@pytest.fixture
def agent_timeouts() -> AgentTimeouts:
    """The timeouts of the server, the tests of a timeout parametrize it with a short one."""
    return AgentTimeouts()


@pytest.fixture
def static_dir() -> Path | None:
    """The tests of the agent and the frontend channel need no frontend, the tests of the static files set one."""
    return None


@pytest.fixture
async def server_url(
    registry: Registry,
    operations_hub: OperationsHub,
    agent_timeouts: AgentTimeouts,
    static_dir: Path | None,
) -> AsyncIterator[str]:
    """The base URL of the server on a random port.

    The socket listens before uvicorn starts, so the kernel queues early connections and the tests do not wait for
    the start.
    """
    app = create_app(
        token=TOKEN,
        registry=registry,
        operations=operations_hub,
        agent_timeouts=agent_timeouts,
        static_dir=static_dir,
    )
    server = create_server(app, host="127.0.0.1", port=0)
    with socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        serving = create_task(server.serve(sockets=[listener]))
        host, port = listener.getsockname()
        yield f"http://{host}:{port}"
        server.should_exit = True
        await serving


@pytest.fixture
async def client(server_url: str) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(base_url=server_url) as client:
        yield client


@pytest.fixture
def websocket_url(server_url: str) -> str:
    return server_url.replace("http", "ws", 1)


@pytest.fixture
def agent_url(websocket_url: str) -> str:
    return f"{websocket_url}/agent"


@pytest.fixture
def run_agent(agent_url: str, monkeypatch: pytest.MonkeyPatch) -> RunAgent:
    """Runs a real agent in `Fidem` of the test application while the context is open.

    The instance ID is `hostname:pid`, and all the agents of a test run in one process, so each agent takes its pid
    from the test: otherwise the agents would replace each other.
    """

    @asynccontextmanager
    async def run(
        *,
        pid: int,
        application: str = APPLICATION,
        version: str = VERSION,
        role: str = ROLE,
        definitions: Collection[Definition] = (),
        allow_execute: bool = False,
    ) -> AsyncGenerator[Fidem]:
        fidem = Fidem(
            name=application,
            version=version,
            role=role,
            definitions=[
                *definitions,
                instance(MsgspecSerializer()),
                DashboardAgent(url=agent_url, token=TOKEN, allow_execute=allow_execute),
            ],
        )
        # The agent builds hello when `Fidem` starts, and the next agent of the test sets its own pid.
        monkeypatch.setattr(agent, "getpid", lambda: pid)
        async with fidem:
            yield fidem

    return run


@pytest.fixture
def connect_client(agent_url: str) -> ConnectClient:
    """Connects a fake agent: the tests of what a real agent never does use it."""

    def connect_client(
        *,
        token: str = TOKEN,
        subprotocol: str = SUBPROTOCOL,
    ) -> AbstractAsyncContextManager[ClientConnection]:
        return connect(
            agent_url,
            subprotocols=[Subprotocol(subprotocol)],
            additional_headers={"Authorization": f"Bearer {token}"},
        )

    return connect_client


@pytest.fixture
def connect_frontend(websocket_url: str) -> ConnectFrontend:
    """Connects a fake frontend to `/api`: the tests of the server do not run the frontend."""

    def connect_frontend(*, origin: str | None = None) -> AbstractAsyncContextManager[ClientConnection]:
        return connect(f"{websocket_url}/api", origin=None if origin is None else Origin(origin))

    return connect_frontend


@pytest.fixture
def wait_for_registry(registry: Registry) -> Iterator[WaitForRegistry]:
    """Waits until the snapshot of the registry equals the expected one."""
    changed = Event()

    def listener(_snapshot: protocol.Registry) -> None:
        changed.set()

    async def wait(expected: protocol.Registry) -> None:
        try:
            async with timeout(5):
                while registry.snapshot() != expected:
                    changed.clear()
                    await changed.wait()
        except TimeoutError:
            pass
        # Shows the difference if the registry has not come to the expected state.
        assert registry.snapshot() == expected

    registry.subscribe(listener)
    yield wait
    registry.unsubscribe(listener)


@pytest.fixture
def fast_metrics(monkeypatch: pytest.MonkeyPatch) -> None:
    """The real agents send their metrics every 0.05 s, so a test does not wait a second for each snapshot."""
    monkeypatch.setattr(agent, "_METRICS_PERIOD", 0.05)


@pytest.fixture
def wait_for_metrics(registry: Registry) -> WaitForMetrics:
    """Waits until the window of the instance holds at least this many snapshots and returns it."""

    async def wait(instance_id: str, count: int) -> Sequence[protocol.InstanceMetrics]:
        added = Event()

        def listener(_snapshot: protocol.InstanceMetrics) -> None:
            added.set()

        registry.subscribe_metrics(instance_id, listener)
        try:
            async with timeout(5):
                while len(window := registry.metrics_window(instance_id) or ()) < count:
                    added.clear()
                    await added.wait()
        finally:
            registry.unsubscribe_metrics(instance_id, listener)
        return window

    return wait
