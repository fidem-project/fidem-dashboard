"""The protocol between the frontend and the server of the dashboard: JSON-RPC 2.0 over WebSocket.

The frontend gets `Manifest`, `Metrics`, `Operations`, `Operation`, `ExecuteParams`, `ExecuteResult`, `OperationFailure`
and the envelopes of requests and responses from `fidem.ext.dashboard.protocol`, the models of this module describe the
rest. Time is a string in ISO 8601, in UTC.
"""

from collections.abc import Sequence
from typing import ClassVar, Final, Literal, TypedDict

from fidem.ext.dashboard.protocol import ExecuteParams, Metrics, Operation, Operations
from msgspec import Struct

__all__ = [
    "EXECUTE",
    "EXECUTION_NOT_ALLOWED",
    "EXECUTION_OUTCOME_UNKNOWN",
    "GET_MANIFEST",
    "GET_METRICS",
    "INSTANCE_NOT_FOUND",
    "INTERNAL_ERROR",
    "MANIFEST_NOT_FOUND",
    "MESSAGE_NOT_FOUND",
    "METRICS",
    "OPERATION",
    "OPERATIONS",
    "OPERATION_FAILED",
    "OPERATION_NOT_FOUND",
    "REGISTRY",
    "SUBSCRIBE",
    "UNSUBSCRIBE",
    "Application",
    "GetManifestParams",
    "GetMetricsParams",
    "Instance",
    "InstanceExecuteParams",
    "InstanceMetrics",
    "InstanceOperation",
    "InstanceOperations",
    "MetricsTopic",
    "Notification",
    "OperationTopic",
    "OperationsTopic",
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
EXECUTE: Final = "execute"
"""The frontend runs a command or a query on an instance: `InstanceExecuteParams`, the result is `ExecuteResult` of the
agent. The answer comes when the operation finishes, however long it takes. A frontend that leaves does not stop the
operation. The errors are `INVALID_PARAMS` and `INTERNAL_ERROR` of JSON-RPC, `INSTANCE_NOT_FOUND`,
`MESSAGE_NOT_FOUND`, `OPERATION_FAILED`, `EXECUTION_NOT_ALLOWED` and `EXECUTION_OUTCOME_UNKNOWN`."""

REGISTRY: Final = "registry"
"""The notification with a snapshot of the registry: the params are `Registry`. A frontend that reads slower than the
registry changes skips snapshots in between, but always gets the latest one."""
METRICS: Final = "metrics"
"""The notification with a snapshot of the metrics of an instance: the params are `InstanceMetrics`. The current state
after `subscribe` is full, the next snapshots carry the changed operations. A frontend that reads slower than the
snapshots come gets the ones in between merged into one."""
OPERATIONS: Final = "operations"
"""The notification with the list of operations of an instance: the params are `InstanceOperations`. The current state
after `subscribe` is full, the next notifications carry the changes. A frontend that reads slower than the changes
come gets them merged into one, and the finished operations past the last 200 count in `dropped`."""
OPERATION: Final = "operation"
"""The notification with the steps of one operation: the params are `InstanceOperation`. The current state after
`subscribe` is full, the next notifications carry the changed steps, and the one with a final status is the last."""

MANIFEST_NOT_FOUND: Final = -32001
INSTANCE_NOT_FOUND: Final = -32002
OPERATION_NOT_FOUND: Final = -32003
"""The connection of the operation has ended, or its agent no longer keeps it: -32001 is the error of a manifest."""
MESSAGE_NOT_FOUND: Final = -32004
"""The instance has no command or query with the name and the version, for example after a deploy."""
OPERATION_FAILED: Final = -32005
"""The executed operation raised an exception, the data is `OperationFailure`."""
EXECUTION_NOT_ALLOWED: Final = -32006
"""The agent of the instance does not allow the execution."""
EXECUTION_OUTCOME_UNKNOWN: Final = -32007
"""The connection of the instance has ended before the answer: the operation may have run, so it is not safe to
repeat it."""
INTERNAL_ERROR: Final = -32603
"""The agent has not answered the subscription to an operation in time, or has answered a request with an error the
frontend does not tell apart."""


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


class OperationsTopic(Struct, frozen=True, tag=OPERATIONS, tag_field="kind"):
    """The list of operations of the instance with this ID, of each of its connections, like `MetricsTopic`."""

    method: ClassVar[str] = OPERATIONS
    instance: str


class OperationTopic(Struct, frozen=True, tag=OPERATION, tag_field="kind"):
    """The steps of one operation of one connection of the instance.

    The numbers of the operations start again when the process restarts, so the topic names the connection by the
    time it connected, as `Instance` of the registry gives it. `subscribe` answers `INSTANCE_NOT_FOUND`,
    `OPERATION_NOT_FOUND` or `INTERNAL_ERROR`. When the connection ends, the subscription stays and gets nothing.
    """

    method: ClassVar[str] = OPERATION
    instance: str
    connected_at: str
    id: int


type Topic = RegistryTopic | MetricsTopic | OperationsTopic | OperationTopic
"""An object with `kind`, the method of the notifications of the topic: other fields are the parameters of the topic."""


class SubscribeParams(TypedDict):
    """The params of `subscribe` and `unsubscribe`."""

    topic: Topic


class GetManifestParams(TypedDict):
    hash: str


class GetMetricsParams(TypedDict):
    instance: str


class InstanceExecuteParams(TypedDict):
    """The params of `execute`: the connection of the instance as `Instance` of the registry gives it, and the request
    to its agent.

    `OperationTopic` with the same connection and the number from the answer follows the executed operation.
    """

    instance: str
    connected_at: str
    execute: ExecuteParams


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
    allow_execute: bool
    """Whether the agent runs `execute`."""


# ── Metrics ───────────────────────────────────────────────


class InstanceMetrics(TypedDict):
    """A snapshot of the metrics of an instance: the notification `metrics` and an element of the window."""

    instance: str
    received_at: str
    """When the server received the snapshot, or the latest of the snapshots merged into it."""
    metrics: Metrics


# ── Operations ────────────────────────────────────────────


class InstanceOperations(TypedDict):
    """The notification `operations`."""

    instance: str
    connected_at: str
    """The connection the numbers of the operations belong to."""
    operations: Operations


class InstanceOperation(TypedDict):
    """The notification `operation`."""

    instance: str
    connected_at: str
    operation: Operation
