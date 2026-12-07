"""The protocol between the frontend and the server of the dashboard: JSON-RPC 2.0 over WebSocket.

The frontend gets `Manifest` from `fidem.ext.dashboard.protocol`, the models of this module describe the rest.
Time is a string in ISO 8601, in UTC.
"""

from collections.abc import Sequence
from typing import TypedDict

__all__ = [
    "Application",
    "Instance",
    "Registry",
    "Role",
    "RoleManifest",
    "Version",
]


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
