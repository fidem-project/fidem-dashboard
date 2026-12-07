from collections import defaultdict
from collections.abc import Callable, Iterable, MutableMapping, MutableSet, Sequence
from dataclasses import dataclass
from datetime import datetime
from itertools import groupby
from operator import attrgetter

from fidem.ext.dashboard.protocol import Manifest

from fidem_dashboard import protocol

__all__ = [
    "Instance",
    "Registry",
    "RegistryListener",
]

type RegistryListener = Callable[[protocol.Registry], None]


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
    connected_at: datetime


class Registry:
    """The processes connected to the dashboard and the manifests of their code, in memory.

    A manifest is kept by its hash while at least one instance runs it, in whichever application, version or role:
    the manifest describes the code without the process.
    """

    def __init__(self) -> None:
        self._instances: MutableMapping[str, Instance] = {}
        self._manifests: MutableMapping[str, Manifest] = {}
        self._listeners: MutableSet[RegistryListener] = set()

    def has_manifest(self, manifest_hash: str) -> bool:
        return manifest_hash in self._manifests

    def add(self, instance: Instance, manifest: Manifest | None) -> Instance | None:
        """Adds the instance and returns the one with the same ID it replaces.

        `manifest` is `None` only when the registry has the manifest of the instance.
        """
        replaced = self._instances.get(instance.id)
        self._instances[instance.id] = instance
        if manifest is not None:
            self._manifests[instance.manifest_hash] = manifest
        if replaced is not None:
            self._forget_unused_manifest(replaced.manifest_hash)
        self._notify()
        return replaced

    def remove(self, instance: Instance) -> None:
        """Removes the instance, unless a new connection has replaced it already."""
        if self._instances.get(instance.id) is not instance:
            return
        del self._instances[instance.id]
        self._forget_unused_manifest(instance.manifest_hash)
        self._notify()

    def snapshot(self) -> protocol.Registry:
        instances = sorted(self._instances.values(), key=attrgetter("application", "version", "role", "id"))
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

    def _forget_unused_manifest(self, manifest_hash: str) -> None:
        if all(instance.manifest_hash != manifest_hash for instance in self._instances.values()):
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
            protocol.Instance(id=instance.id, connected_at=instance.connected_at.isoformat()),
        )
    # The hash orders groups of the same size, so that equal registries give equal snapshots.
    groups = sorted(by_hash.items(), key=lambda group: (-len(group[1]), group[0]))
    return [protocol.RoleManifest(hash=manifest_hash, instances=group) for manifest_hash, group in groups]
