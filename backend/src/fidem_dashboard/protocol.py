"""The protocol between the frontend and the server of the dashboard: JSON-RPC 2.0 over WebSocket.

The frontend gets `Manifest` and the envelopes of requests and responses from `fidem.ext.dashboard.protocol`, the
models of this module describe the rest. Time is a string in ISO 8601, in UTC.
"""

from collections.abc import Sequence
from typing import Final, Literal, TypedDict

__all__ = [
    "GET_MANIFEST",
    "MANIFEST_NOT_FOUND",
    "REGISTRY",
    "SUBSCRIBE",
    "UNSUBSCRIBE",
    "Application",
    "GetManifestParams",
    "Instance",
    "Notification",
    "Registry",
    "RegistryTopic",
    "Role",
    "RoleManifest",
    "SubscribeParams",
    "Topic",
    "Version",
]

SUBSCRIBE: Final = "subscribe"
"""The frontend subscribes to a topic: `SubscribeParams`, the result is `None`. Right after the result the server sends
the current state of the topic, then each change of it. A repeated subscription sends the current state again."""
UNSUBSCRIBE: Final = "unsubscribe"
"""The frontend unsubscribes from a topic: `SubscribeParams`, the result is `None`, even without a subscription. No
notification of the topic comes after the result."""
GET_MANIFEST: Final = "get_manifest"
"""The frontend asks for a manifest: `GetManifestParams`, the result is `Manifest` or the error
`MANIFEST_NOT_FOUND`."""
REGISTRY: Final = "registry"
"""The notification with a snapshot of the registry: the params are `Registry`. A frontend that reads slower than the
registry changes skips snapshots in between, but always gets the latest one."""

MANIFEST_NOT_FOUND: Final = -32001


# ── Messages ──────────────────────────────────────────────
class Notification[ParamsT](TypedDict):
    """The protocol of the agent has no notifications of the server, so the envelope lives here."""

    jsonrpc: Literal["2.0"]
    method: str
    params: ParamsT


class RegistryTopic(TypedDict):
    kind: Literal["registry"]


type Topic = RegistryTopic
"""An object with `kind`: the topics of the next stages get parameters, such as the instance of its metrics."""


class SubscribeParams(TypedDict):
    """The params of `subscribe` and `unsubscribe`."""

    topic: Topic


class GetManifestParams(TypedDict):
    hash: str


# ── Registry ──────────────────────────────────────────────


class Registry(TypedDict):
    """The snapshot of the registry: the processes connected to the dashboard grouped by their code."""

    applications: Sequence[Application]
    """By name."""


class Application(TypedDict):
    name: str
    versions: Sequence[Version]
    """By the version string."""


class Version(TypedDict):
    version: str
    roles: Sequence[Role]
    """By name."""


class Role(TypedDict):
    name: str
    manifests: Sequence[RoleManifest]
    """By the number of instances, the largest group first. More than one group means the instances of the role
    run different code."""


class RoleManifest(TypedDict):
    hash: str
    instances: Sequence[Instance]
    """By ID."""


class Instance(TypedDict):
    id: str
    """`hostname:pid`."""
    connected_at: str
