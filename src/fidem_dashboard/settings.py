from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Final, Self

__all__ = [
    "Settings",
    "SettingsError",
]

_TOKEN_VAR: Final = "FIDEM_DASHBOARD_TOKEN"  # noqa: S105 - the name of the variable, not the token
_HOST_VAR: Final = "FIDEM_DASHBOARD_HOST"
_PORT_VAR: Final = "FIDEM_DASHBOARD_PORT"

_DEFAULT_HOST: Final = "0.0.0.0"  # noqa: S104 - the server in a container listens on all interfaces
_DEFAULT_PORT: Final = 8000
_MAX_PORT: Final = 65535


class SettingsError(Exception):
    """The environment does not configure the server: the message names the variable and what is wrong with it."""


@dataclass(frozen=True, slots=True, kw_only=True)
class Settings:
    token: str = field(repr=False)
    """Agents present it to connect. Without it anyone who reaches `/agent` could fill the registry."""
    host: str
    port: int

    @classmethod
    def from_env(cls, environ: Mapping[str, str]) -> Self:
        """Reads the settings, an empty variable counts as an unset one."""
        token = environ.get(_TOKEN_VAR)
        if not token:
            raise SettingsError(f"{_TOKEN_VAR} is not set")
        port = environ.get(_PORT_VAR)
        return cls(
            token=token,
            host=environ.get(_HOST_VAR) or _DEFAULT_HOST,
            port=_parse_port(port) if port else _DEFAULT_PORT,
        )


def _parse_port(value: str) -> int:
    error = SettingsError(f"{_PORT_VAR} must be an integer from 1 to {_MAX_PORT}, got {value!r}")
    try:
        port = int(value)
    except ValueError:
        raise error from None
    if not 1 <= port <= _MAX_PORT:
        raise error
    return port
