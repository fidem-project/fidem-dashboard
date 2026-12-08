"""The application of the shop: the definitions it runs with and the role of its process."""

from typing import Final

from fidem import Definition, Fidem, instance
from fidem.ext.memory import MemoryOutbox
from fidem.ext.msgspec import MsgspecSerializer

from examples.shop import infrastructure, logic
from examples.shop.infrastructure import Settings, log_slow_effects
from examples.shop.logic import retry_on_conflict

__all__ = [
    "APPLICATION",
    "ROLE",
    "create_fidem",
]

APPLICATION: Final = "shop"
ROLE: Final = "web"

_VERSION: Final = "1.0.0"


def create_fidem(*, agent: Definition | None = None) -> Fidem:
    """The outbox lives in the memory, so the process dispatches the events it writes itself."""
    definitions: list[Definition] = [
        instance(Settings()),
        # The dashboard shows the schemas of the messages, so it needs a serializer.
        instance(MsgspecSerializer()),
        MemoryOutbox(),
    ]
    if agent is not None:
        definitions.append(agent)
    return Fidem(
        name=APPLICATION,
        version=_VERSION,
        role=ROLE,
        modules=[logic, infrastructure],
        definitions=definitions,
        middlewares=[retry_on_conflict],
        effect_middlewares=[log_slow_effects],
    )
