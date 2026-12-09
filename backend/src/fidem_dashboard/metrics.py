"""The window of the metrics of an instance: its snapshots of the last 15 minutes, thinned out with age.

The counters of the snapshots accumulate, so merging two snapshots into one loses no precision: a dropped snapshot
leaves a longer step between the remaining ones.
"""

from collections.abc import Sequence
from typing import Final

from fidem.ext.dashboard.protocol import Metrics, OperationKind, OperationMetrics

from fidem_dashboard.protocol import InstanceMetrics

__all__ = [
    "InvalidSnapshotError",
    "MetricsWindow",
    "merge",
]

_RECENT_SECONDS: Final = 5 * 60
"""The window keeps every snapshot this young."""
_SPAN_SECONDS: Final = 15 * 60
"""The snapshots older than this merge into the full snapshot at the start of the window."""
_SLOT_SECONDS: Final = 10
"""An older snapshot keeps the last one of each slot of this length."""

type _OperationKey = tuple[OperationKind, str]
"""The name alone is ambiguous: a command may be named like a handler of an event, `event.handler`."""


def merge(older: InstanceMetrics, newer: InstanceMetrics) -> InstanceMetrics:
    """The snapshot that would have come instead of both.

    A full newer snapshot starts a new connection of the agent and replaces the older one. Otherwise the newer values
    replace the older ones operation by operation, the maximum of the lag of the event loop covers both periods, and
    the merged snapshot is full if the older one is.
    """
    if newer["metrics"]["full"]:
        return newer
    return InstanceMetrics(
        instance=newer["instance"],
        received_at=newer["received_at"],
        metrics=_merge_metrics(older["metrics"], newer["metrics"]),
    )


def _merge_metrics(older: Metrics, newer: Metrics) -> Metrics:
    operations: dict[_OperationKey, OperationMetrics] = {
        (operation["kind"], operation["name"]): operation for operation in older["operations"]
    }
    operations.update(((operation["kind"], operation["name"]), operation) for operation in newer["operations"])
    merged = Metrics(
        uptime=newer["uptime"],
        full=older["full"],
        operations=list(operations.values()),
        loop_lag_max=max(older["loop_lag_max"], newer["loop_lag_max"]),
        cpu_seconds=newer["cpu_seconds"],
        memory_bytes=newer["memory_bytes"],
    )
    if "duration_buckets" in older:
        merged["duration_buckets"] = older["duration_buckets"]
    return merged


class InvalidSnapshotError(ValueError):
    """The snapshot cannot continue the window: the agent breaks the protocol."""


class MetricsWindow:
    """The snapshots of one connection of an instance and its current state.

    The age of a snapshot is the difference of `uptime` from the latest one: the agent counts it from its start, so
    it grows within a connection and needs no clock of the server. The window keeps every snapshot of the last
    5 minutes, the last snapshot of each 10-second slot of `uptime` from 5 to 15 minutes, and merges the older ones
    into the first snapshot, the full one. So the window of a busy instance holds about 360 snapshots.
    """

    def __init__(self) -> None:
        self._snapshots: list[InstanceMetrics] = []
        self._current: InstanceMetrics | None = None

    @property
    def snapshots(self) -> Sequence[InstanceMetrics]:
        """From the oldest: the first one is full, the next carry the operations changed since the previous one."""
        return tuple(self._snapshots)

    @property
    def current(self) -> InstanceMetrics | None:
        """All the snapshots merged into a full one, `None` before the first snapshot."""
        return self._current

    def add(self, snapshot: InstanceMetrics) -> None:
        """Adds the snapshot of the connection, raises `InvalidSnapshotError` if the window cannot start with it.

        The window starts with a full snapshot, and a full snapshot has the buckets of the durations.
        """
        metrics = snapshot["metrics"]
        if self._current is None and not metrics["full"]:
            raise InvalidSnapshotError("the first snapshot is not full")
        if metrics["full"] and "duration_buckets" not in metrics:
            raise InvalidSnapshotError("a full snapshot without duration_buckets")
        self._current = snapshot if self._current is None else merge(self._current, snapshot)
        self._snapshots.append(snapshot)
        self._snapshots = _thin_out(self._snapshots)


def _thin_out(snapshots: Sequence[InstanceMetrics]) -> list[InstanceMetrics]:
    """Merges each dropped snapshot into the next remaining one, so the first remaining one stays full."""
    latest = snapshots[-1]["metrics"]["uptime"]
    remaining: list[InstanceMetrics] = []
    for snapshot in snapshots:
        if remaining and _merges_into(remaining[-1], snapshot, latest=latest):
            remaining[-1] = merge(remaining[-1], snapshot)
        else:
            remaining.append(snapshot)
    return remaining


def _merges_into(previous: InstanceMetrics, snapshot: InstanceMetrics, *, latest: float) -> bool:
    uptime = snapshot["metrics"]["uptime"]
    age = latest - uptime
    same_slot = previous["metrics"]["uptime"] // _SLOT_SECONDS == uptime // _SLOT_SECONDS
    return age > _SPAN_SECONDS or (age > _RECENT_SECONDS and same_slot)
