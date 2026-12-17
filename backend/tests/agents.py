"""The test application, the expected snapshots of the registry, of metrics and of operations, the messages of a fake
agent and a fake link of the hub to an agent."""

from asyncio import Queue, sleep, timeout
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from json import dumps, loads
from socket import gethostname
from typing import Any, Final, override
from unittest.mock import ANY

from fidem import Fidem, Query, query, query_handler
from fidem.ext.dashboard.manifest import build_manifest, manifest_hash as hash_of
from fidem.ext.dashboard.protocol import (
    HELLO,
    METRICS,
    OPERATION,
    OPERATIONS,
    ExecuteParams,
    HelloParams,
    Manifest,
    Metrics,
    Operation,
    OperationKind,
    OperationMetrics,
    Operations,
    OperationStatus,
    OperationStep,
    OperationSummary,
    SubscriptionParams,
)
from fidem.ext.msgspec import MsgspecSerializer
from websockets.asyncio.client import ClientConnection

from fidem_dashboard import protocol
from fidem_dashboard.jsonrpc import JsonRpcError
from fidem_dashboard.operations import AgentLink, OnAnswer
from fidem_dashboard.registry import Instance, Registry

TOKEN: Final = "secret"
APPLICATION: Final = "wallets"
VERSION: Final = "1.0.0"
ROLE: Final = "web"

EMPTY_MANIFEST: Final = Manifest(
    commands=[],
    queries=[],
    events=[],
    message_middlewares=[],
    guards=[],
    inputs=[],
    effects=[],
    effect_middlewares=[],
    dependencies=[],
)


@query("ping")
@dataclass(frozen=True, slots=True)
class Ping(Query[str]):
    pass


@query_handler
def ping(query: Ping) -> str:
    return "pong"


def instance_id(pid: int) -> str:
    """The ID of the instance of an agent the test started with this pid."""
    return f"{gethostname()}:{pid}"


def manifest_of(fidem: Fidem) -> Manifest:
    """The manifest the agent of this `Fidem` gives."""
    return build_manifest(fidem.model, MsgspecSerializer())


def manifest_hash(fidem: Fidem) -> str:
    return hash_of(manifest_of(fidem))


# ── Snapshots ─────────────────────────────────────────────
def snapshot(*applications: protocol.Application) -> protocol.Registry:
    return protocol.Registry(applications=list(applications))


def application(name: str, *versions: protocol.Version) -> protocol.Application:
    return protocol.Application(name=name, versions=list(versions))


def version(version: str, *roles: protocol.Role) -> protocol.Version:
    return protocol.Version(version=version, roles=list(roles))


def role(name: str, *manifests: protocol.RoleManifest) -> protocol.Role:
    return protocol.Role(name=name, manifests=list(manifests))


def manifest(manifest_hash: str, *instance_ids: str, allow_execute: bool = False) -> protocol.RoleManifest:
    """A group of instances, any connection time."""
    return protocol.RoleManifest(
        hash=manifest_hash,
        instances=[
            protocol.Instance(id=instance_id, connected_at=ANY, allow_execute=allow_execute)
            for instance_id in instance_ids
        ],
    )


def one_instance(fidem: Fidem, pid: int, *, allow_execute: bool = False) -> protocol.Registry:
    """The registry with the one agent of the test application."""
    group = manifest(manifest_hash(fidem), instance_id(pid), allow_execute=allow_execute)
    return snapshot(application(APPLICATION, version(VERSION, role(ROLE, group))))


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


# ── Metrics ───────────────────────────────────────────────
DURATION_BUCKETS: Final = (0.001, 0.01)
FAKE_INSTANCE: Final = "fake:1"
"""The ID of the instance of the fake agent."""


def metrics(
    uptime: float,
    *operations: OperationMetrics,
    full: bool = False,
    loop_lag_max: float = 0.0,
) -> Metrics:
    """A snapshot as an agent sends it: CPU time grows with `uptime`, a full snapshot has the buckets."""
    snapshot = Metrics(
        uptime=uptime,
        full=full,
        operations=list(operations),
        loop_lag_max=loop_lag_max,
        cpu_seconds=uptime / 10,
        memory_bytes=None,
    )
    if full:
        snapshot["duration_buckets"] = list(DURATION_BUCKETS)
    return snapshot


def operation(name: str, started: int, *, kind: OperationKind = "command_handler") -> OperationMetrics:
    """An operation that has finished each time it started, all within the first bucket."""
    return OperationMetrics(
        name=name,
        kind=kind,
        started=started,
        succeeded=started,
        failed=0,
        cancelled=0,
        durations=[started, 0, 0],
    )


def instance_metrics(
    uptime: float,
    *operations: OperationMetrics,
    full: bool = False,
    loop_lag_max: float = 0.0,
) -> protocol.InstanceMetrics:
    """A snapshot of the fake agent as the server keeps it, received `uptime` seconds after the epoch."""
    return protocol.InstanceMetrics(
        instance=FAKE_INSTANCE,
        received_at=received_at(uptime).isoformat(),
        metrics=metrics(uptime, *operations, full=full, loop_lag_max=loop_lag_max),
    )


def received_at(uptime: float) -> datetime:
    return datetime.fromtimestamp(uptime, UTC)


def uptimes(snapshots: Sequence[protocol.InstanceMetrics]) -> Sequence[float]:
    return [snapshot["metrics"]["uptime"] for snapshot in snapshots]


# ── Fake agent ────────────────────────────────────────────
def fake_instance(*, role: str = ROLE) -> Instance:
    """The instance of the fake agent as the server adds it to the registry."""
    return Instance(
        id=FAKE_INSTANCE,
        application=APPLICATION,
        version=VERSION,
        role=role,
        manifest_hash="fake-hash",
        allow_execute=False,
        connected_at=datetime.now(UTC),
    )


def hello_params(
    *,
    instance: str = FAKE_INSTANCE,
    application: str = APPLICATION,
    version: str = VERSION,
    role: str = ROLE,
    manifest_hash: str = "fake-hash",
) -> HelloParams:
    return HelloParams(
        application=application,
        version=version,
        role=role,
        instance=instance,
        manifest_hash=manifest_hash,
    )


async def send(client: ClientConnection, message: object) -> None:
    await client.send(dumps(message))


async def send_hello(client: ClientConnection, params: object, *, request_id: int = 1) -> None:
    await send(client, {"jsonrpc": "2.0", "id": request_id, "method": HELLO, "params": params})


async def receive(client: ClientConnection) -> Any:
    async with timeout(5):
        return loads(await client.recv())


async def wait_closed(client: ClientConnection) -> tuple[int | None, str | None]:
    """Waits until the server closes the connection, returns the code and the reason."""
    async with timeout(5):
        await client.wait_closed()
    return client.close_code, client.close_reason


async def join(client: ClientConnection, params: HelloParams) -> None:
    """Says hello and gives the manifest if the server asks for it."""
    await send_hello(client, params)
    message = await receive(client)
    if "method" in message:
        await send(client, {"jsonrpc": "2.0", "id": message["id"], "result": EMPTY_MANIFEST})
        message = await receive(client)
    assert message == {"jsonrpc": "2.0", "id": 1, "result": None}


async def send_metrics(client: ClientConnection, params: object) -> None:
    await send(client, {"jsonrpc": "2.0", "method": METRICS, "params": params})


# ── Operations ────────────────────────────────────────────
def summary(operation_id: int, *, status: OperationStatus = "succeeded") -> OperationSummary:
    """A row of the list of operations as the agent sends it."""
    running = status == "running"
    return OperationSummary(
        id=operation_id,
        kind="command_handler",
        name="pay",
        message_id=f"message-{operation_id}",
        started_at=1_700_000_000.0 + operation_id,
        duration=None if running else 0.01,
        status=status,
        error_type="examples.ShopError" if status == "failed" else None,
        steps=1,
        dropped_steps=0,
    )


def step(index: int, *, duration: float | None = 0.001) -> OperationStep:
    return OperationStep(
        index=index,
        parent=None if index == 0 else 0,
        kind="command_handler" if index == 0 else "effect",
        name="pay" if index == 0 else f"effect-{index}",
        offset=index / 1000,
        duration=duration,
        error=None,
    )


def operations(*summaries: OperationSummary, full: bool = False, dropped: int = 0) -> Operations:
    return Operations(full=full, operations=list(summaries), dropped=dropped)


def operation_state(row: OperationSummary, *steps: OperationStep, full: bool = False) -> Operation:
    return Operation(full=full, operation=row, steps=list(steps))


async def send_operations(client: ClientConnection, params: Operations) -> None:
    await send(client, {"jsonrpc": "2.0", "method": OPERATIONS, "params": params})


async def send_operation(client: ClientConnection, params: Operation) -> None:
    await send(client, {"jsonrpc": "2.0", "method": OPERATION, "params": params})


async def receive_request(client: ClientConnection, method: str) -> tuple[int, object]:
    """Receives the next request of the server, checks its method and returns its id and params."""
    message = await receive(client)
    assert message["method"] == method, message
    return message["id"], message["params"]


async def answer(client: ClientConnection, request_id: int, result: object = None) -> None:
    await send(client, {"jsonrpc": "2.0", "id": request_id, "result": result})


async def refuse(client: ClientConnection, request_id: int, code: int, message: str) -> None:
    await send(client, {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}})


# ── Fake link ────────────────────────────────────────────
@dataclass(eq=False)
class LinkRequest:
    """A request of the hub to the fake link: the test answers it."""

    method: str
    topic: object
    on_answer: OnAnswer = field(repr=False)

    def accept(self) -> None:
        self.on_answer(None)

    def refuse(self, code: int, message: str) -> None:
        self.on_answer(JsonRpcError(code, message))


class FakeLink(AgentLink):
    """The agent of one connection without the server: a test takes each request of the hub and answers it."""

    def __init__(self) -> None:
        self._requests: Queue[LinkRequest] = Queue()

    @override
    def request(self, method: str, params: SubscriptionParams | ExecuteParams, on_answer: OnAnswer) -> None:
        assert "topic" in params, "the hub only subscribes"
        self._requests.put_nowait(LinkRequest(method, params["topic"], on_answer))

    async def next_request(self) -> LinkRequest:
        async with timeout(5):
            return await self._requests.get()

    async def assert_no_request(self) -> None:
        # The frontends that wait for the hub in tasks send their requests first.
        for _ in range(5):
            await sleep(0)
        assert self._requests.empty()
