"""The load on the shop for the dashboard: customers place, pay, check and cancel orders, and the staff restocks.

About a tenth of the calls fail with an error of the shop, and the stock runs out from time to time, so the graphs show
the rates, the errors and the cancellations of orders without stock.
"""

from asyncio import TaskGroup, sleep
from collections.abc import MutableSequence
from contextlib import suppress
from dataclasses import replace
from random import Random
from typing import Final

from fidem import Fidem

from examples.shop.domain import ShopError
from examples.shop.infrastructure import TEA
from examples.shop.logic import (
    AddProductCommand,
    ApiKey,
    CancelOrderCommand,
    GetOrderQuery,
    ListProductsQuery,
    PayOrderCommand,
    PlaceOrderCommand,
)

__all__ = [
    "run_load",
]

_CUSTOMER_KEYS: Final = ("alice-key", "bob-key", "carol-key")
_STAFF_KEY: Final = "bob-key"
_RESTOCKED_TEA: Final = replace(TEA, stock=20)
_MIN_PAUSE_SECONDS: Final = 0.1
_MAX_PAUSE_SECONDS: Final = 1.0
_RESTOCK_SECONDS: Final = 10.0


async def run_load(fidem: Fidem) -> None:
    """Calls the commands and the queries of the running shop until cancelled."""
    random = Random()  # noqa: S311 - the load needs no secure randomness
    async with TaskGroup() as group:
        for key in _CUSTOMER_KEYS:
            group.create_task(_shop(fidem, ApiKey(key), random))
        group.create_task(_restock(fidem, ApiKey(_STAFF_KEY)))


async def _shop(fidem: Fidem, key: ApiKey, random: Random) -> None:
    """A customer acts after a random pause, the errors of the shop are part of the load."""
    unpaid: list[str] = []
    while True:
        await sleep(random.uniform(_MIN_PAUSE_SECONDS, _MAX_PAUSE_SECONDS))
        with suppress(ShopError):
            await _act(fidem, key, unpaid, random)


async def _act(fidem: Fidem, key: ApiKey, unpaid: MutableSequence[str], random: Random) -> None:
    """One call: 5% place an order of an unknown product and 5% look for an unknown order, both fail."""
    roll = random.random()
    if roll < 0.05:
        await fidem.handle(PlaceOrderCommand(sku="coffee", quantity=1), key)
    elif roll < 0.1:
        await fidem.handle(GetOrderQuery(order_id="unknown"), key)
    elif roll < 0.3:
        await fidem.handle(ListProductsQuery(), key)
    elif roll < 0.55 or not unpaid:
        order = await fidem.handle(PlaceOrderCommand(sku=TEA.sku, quantity=random.randint(1, 3)), key)
        unpaid.append(order.id)
    elif roll < 0.65:
        await fidem.handle(GetOrderQuery(order_id=random.choice(unpaid)), key)
    elif roll < 0.9:
        await fidem.handle(PayOrderCommand(order_id=unpaid.pop(random.randrange(len(unpaid)))), key)
    else:
        await fidem.handle(CancelOrderCommand(order_id=unpaid.pop(random.randrange(len(unpaid)))), key)


async def _restock(fidem: Fidem, staff_key: ApiKey) -> None:
    while True:
        await fidem.handle(AddProductCommand(_RESTOCKED_TEA), staff_key)
        await sleep(_RESTOCK_SECONDS)
