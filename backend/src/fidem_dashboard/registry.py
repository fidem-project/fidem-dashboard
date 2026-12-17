from collections import defaultdict
from collections.abc import Callable, Iterable, MutableMapping, MutableSet, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from itertools import groupby
from operator import attrgetter

from fidem.ext.dashboard.protocol import Manifest, Metrics

from fidem_dashboard import protocol
from fidem_dashboard.metrics import MetricsWindow

__all__ = [
    "Instance",
    "MetricsListener",
    "Registry",
    "RegistryListener",
]

type RegistryListener = Callable[[protocol.Registry], None]
type MetricsListener = Callable[[protocol.InstanceMetrics], None]


@dataclass(frozen=True, slots=True, kw_only=True, eq=False)
class Instance:
    """A process connected to the dashboard.

    Instances are compared by identity: a new connection with the same ID is another instance.
    """

    id: str
    application: str
    version: str
    role: str
    manifest_hash: str
    allow_execute: bool
    connected_at: datetime


@dataclass(frozen=True, slots=True)
class _Entry:
    """An instance in the registry with the window of the metrics of its connection."""

    instance: Instance
    metrics: MetricsWindow = field(default_factory=MetricsWindow)


class Registry:
    """The processes connected to the dashboard, the manifests of their code and their metrics, in memory.

    A manifest is kept by its hash while at least one instance runs it, in whichever application, version or role:
    the manifest describes the code without the process. The metrics of an instance live while its connection does.
    """

    def __init__(self) -> None:
        self._entries: MutableMapping[str, _Entry] = {}
        self._manifests: MutableMapping[str, Manifest] = {}
        self._listeners: MutableSet[RegistryListener] = set()
        self._metrics_listeners: defaultdict[str, set[MetricsListener]] = defaultdict(set)
        """By instance ID: a listener waits for an instance that has not connected yet, or for its next connection."""

    def instance(self, instance_id: str) -> Instance | None:
        """The current connection of the instance, `None` if it is not connected."""
        entry = self._entries.get(instance_id)
        return None if entry is None else entry.instance

    def manifest(self, manifest_hash: str) -> Manifest | None:
        return self._manifests.get(manifest_hash)

    def add(self, instance: Instance, manifest: Manifest) -> Instance | None:
        """Adds the instance with its manifest and returns the instance with the same ID it replaces."""
        replaced = self._entries.get(instance.id)
        self._entries[instance.id] = _Entry(instance)
        self._manifests[instance.manifest_hash] = manifest
        if replaced is not None:
            self._forget_unused_manifest(replaced.instance.manifest_hash)
        self._notify()
        return None if replaced is None else replaced.instance

    def remove(self, instance: Instance) -> None:
        """Removes the instance, unless a new connection has replaced it already."""
        if not self._is_current(instance):
            return
        del self._entries[instance.id]
        self._forget_unused_manifest(instance.manifest_hash)
        self._notify()

    def add_metrics(self, instance: Instance, metrics: Metrics, *, received_at: datetime) -> None:
        """Adds a snapshot of the connection of the instance, unless a new connection has replaced it already.

        Raises `InvalidSnapshotError` if the window of the connection cannot start with the snapshot.
        """
        if not self._is_current(instance):
            return
        snapshot = protocol.InstanceMetrics(instance=instance.id, received_at=received_at.isoformat(), metrics=metrics)
        self._entries[instance.id].metrics.add(snapshot)
        for listener in tuple(self._metrics_listeners.get(instance.id, ())):
            listener(snapshot)

    def metrics_window(self, instance_id: str) -> Sequence[protocol.InstanceMetrics] | None:
        """The window of the metrics of the instance, `None` if it is not connected."""
        entry = self._entries.get(instance_id)
        return None if entry is None else entry.metrics.snapshots

    def current_metrics(self, instance_id: str) -> protocol.InstanceMetrics | None:
        """The full current state of the instance, `None` if it is not connected or has sent no snapshot yet."""
        entry = self._entries.get(instance_id)
        return None if entry is None else entry.metrics.current

    def snapshot(self) -> protocol.Registry:
        instances = sorted(
            (entry.instance for entry in self._entries.values()),
            key=attrgetter("application", "version", "role", "id"),
        )
        return protocol.Registry(
            applications=[
                protocol.Application(name=name, versions=_versions(group))
                for name, group in groupby(instances, key=attrgetter("application"))
            ],
        )

    def subscribe(self, listener: RegistryListener) -> None:
        """Calls the listener with a new snapshot after each change. The listener must not raise."""
        self._listeners.add(listener)

    def unsubscribe(self, listener: RegistryListener) -> None:
        self._listeners.discard(listener)

    def subscribe_metrics(self, instance_id: str, listener: MetricsListener) -> None:
        """Calls the listener with each snapshot of the instance with this ID. The listener must not raise."""
        self._metrics_listeners[instance_id].add(listener)

    def unsubscribe_metrics(self, instance_id: str, listener: MetricsListener) -> None:
        listeners = self._metrics_listeners.get(instance_id)
        if listeners is None:
            return
        listeners.discard(listener)
        if not listeners:
            del self._metrics_listeners[instance_id]

    def _is_current(self, instance: Instance) -> bool:
        entry = self._entries.get(instance.id)
        return entry is not None and entry.instance is instance

    def _forget_unused_manifest(self, manifest_hash: str) -> None:
        if all(entry.instance.manifest_hash != manifest_hash for entry in self._entries.values()):
            del self._manifests[manifest_hash]

    def _notify(self) -> None:
        if not self._listeners:
            return
        snapshot = self.snapshot()
        for listener in tuple(self._listeners):
            listener(snapshot)


def _versions(instances: Iterable[Instance]) -> Sequence[protocol.Version]:
    return [
        protocol.Version(version=version, roles=_roles(group))
        for version, group in groupby(instances, key=attrgetter("version"))
    ]


def _roles(instances: Iterable[Instance]) -> Sequence[protocol.Role]:
    return [
        protocol.Role(name=name, manifests=_manifests(group))
        for name, group in groupby(instances, key=attrgetter("role"))
    ]


def _manifests(instances: Iterable[Instance]) -> Sequence[protocol.RoleManifest]:
    by_hash: defaultdict[str, list[protocol.Instance]] = defaultdict(list)
    for instance in instances:
        by_hash[instance.manifest_hash].append(
            protocol.Instance(
                id=instance.id,
                connected_at=instance.connected_at.isoformat(),
                allow_execute=instance.allow_execute,
            ),
        )
    # The hash orders groups of the same size, so that equal registries give equal snapshots.
    groups = sorted(by_hash.items(), key=lambda group: (-len(group[1]), group[0]))
    return [protocol.RoleManifest(hash=manifest_hash, instances=group) for manifest_hash, group in groups]
