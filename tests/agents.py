"""The test application, the expected snapshots of the registry and the messages of a fake agent."""

from asyncio import timeout
from dataclasses import dataclass
from json import dumps, loads
from socket import gethostname
from typing import Any, Final
from unittest.mock import ANY

from fidem import Fidem, Query, query, query_handler
from fidem.ext.dashboard.manifest import build_manifest, manifest_hash as hash_of
from fidem.ext.dashboard.protocol import HELLO, HelloParams, Manifest
from fidem.ext.msgspec import MsgspecSerializer
from websockets.asyncio.client import ClientConnection

from fidem_dashboard import protocol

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


def manifest(manifest_hash: str, *instance_ids: str) -> protocol.RoleManifest:
    """A group of instances, any connection time."""
    return protocol.RoleManifest(
        hash=manifest_hash,
        instances=[protocol.Instance(id=instance_id, connected_at=ANY) for instance_id in instance_ids],
    )


def one_instance(fidem: Fidem, pid: int) -> protocol.Registry:
    """The registry with the one agent of the test application."""
    return snapshot(
        application(APPLICATION, version(VERSION, role(ROLE, manifest(manifest_hash(fidem), instance_id(pid)))))
    )


# ── Fake agent ────────────────────────────────────────────
def hello_params(
    *,
    instance: str = "fake:1",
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
