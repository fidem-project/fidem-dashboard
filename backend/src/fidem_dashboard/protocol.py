"""The protocol between the frontend and the server of the dashboard: JSON-RPC 2.0 over WebSocket.

The frontend gets `Manifest`, `Metrics` and the envelopes of requests and responses from
`fidem.ext.dashboard.protocol`, the models of this module describe the rest. Time is a string in ISO 8601, in UTC.
"""

from collections.abc import Sequence
from typing import ClassVar, Final, Literal, TypedDict

from fidem.ext.dashboard.protocol import Metrics
from msgspec import Struct

__all__ = [
    "GET_MANIFEST",
    "GET_METRICS",
    "INSTANCE_NOT_FOUND",
    "MANIFEST_NOT_FOUND",
    "METRICS",
    "REGISTRY",
    "SUBSCRIBE",
    "UNSUBSCRIBE",
    "Application",
    "GetManifestParams",
    "GetMetricsParams",
    "Instance",
    "InstanceMetrics",
    "MetricsTopic",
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
GET_METRICS: Final = "get_metrics"
"""The frontend asks for the window of the metrics of an instance: `GetMetricsParams`, the result is
`Sequence[InstanceMetrics]` from the oldest, or the error `INSTANCE_NOT_FOUND`. The window starts with a full snapshot,
an instance that has sent none yet has an empty one."""
REGISTRY: Final = "registry"
"""The notification with a snapshot of the registry: the params are `Registry`. A frontend that reads slower than the
registry changes skips snapshots in between, but always gets the latest one."""
METRICS: Final = "metrics"
"""The notification with a snapshot of the metrics of an instance: the params are `InstanceMetrics`. The current state
after `subscribe` is full, the next snapshots carry the changed operations. A frontend that reads slower than the
snapshots come gets the ones in between merged into one."""

MANIFEST_NOT_FOUND: Final = -32001
INSTANCE_NOT_FOUND: Final = -32002


# ── Messages ──────────────────────────────────────────────
class Notification[ParamsT](TypedDict):
    """The protocol of the agent has no notifications of the server, so the envelope lives here."""

    jsonrpc: Literal["2.0"]
    method: str
    params: ParamsT


# msgspec takes a union of objects only as tagged structs, the tag is `kind` on the wire and the method of the
# notifications of the topic. A topic is hashable, so it keys the notifications waiting to be sent.
class RegistryTopic(Struct, frozen=True, tag=REGISTRY, tag_field="kind"):
    method: ClassVar[str] = REGISTRY


class MetricsTopic(Struct, frozen=True, tag=METRICS, tag_field="kind"):
    """The metrics of the instance with this ID, of each of its connections: it need not be connected yet."""

    method: ClassVar[str] = METRICS
    instance: str


type Topic = RegistryTopic | MetricsTopic
"""An object with `kind`, the method of the notifications of the topic: other fields are the parameters of the topic."""


class SubscribeParams(TypedDict):
    """The params of `subscribe` and `unsubscribe`."""

    topic: Topic


class GetManifestParams(TypedDict):
    hash: str


class GetMetricsParams(TypedDict):
    instance: str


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


# ── Metrics ───────────────────────────────────────────────


class InstanceMetrics(TypedDict):
    """A snapshot of the metrics of an instance: the notification `metrics` and an element of the window."""

    instance: str
    received_at: str
    """When the server received the snapshot, or the latest of the snapshots merged into it."""
    metrics: Metrics
