"""The handlers of the effects of the shop and their dependencies: everything lives in the memory of the process.

The store stands in for a database, the gateway and the carrier stand in for external services and only log what
they would do. A write goes into the unit of work of its transaction and reaches the store when the transaction ends.
"""

from asyncio import CancelledError, Queue, create_task, sleep
from collections.abc import AsyncGenerator, MutableMapping, MutableSequence, Sequence
from contextlib import suppress
from dataclasses import dataclass, field, replace
from decimal import Decimal
from logging import getLogger
from math import exp, log
from random import uniform
from time import perf_counter
from typing import Final

from fidem import (
    CallNext,
    EffectCall,
    EffectDependencyLifetime,
    EffectId,
    dependency,
    effect_handler,
    effect_middleware,
)

from examples.shop.domain import Customer, Order, OrderStatus, Product
from examples.shop.effects import (
    BookShipmentEffect,
    ChargeCardEffect,
    CreateOrderEffect,
    FindCustomerEffect,
    GetOrderEffect,
    GetProductEffect,
    ListProductsEffect,
    RecordAuditEffect,
    ReleaseStockEffect,
    ReserveStockEffect,
    SaveProductEffect,
    SendEmailEffect,
    SetOrderStatusEffect,
)

__all__ = [
    "TEA",
    "Settings",
    "log_slow_effects",
]

_logger: Final = getLogger(__name__)

TEA: Final = Product(sku="tea", name="Sencha", price=Decimal("8.90"), stock=10)
"""The product the store is seeded with."""

_SLOW_EFFECT_SECONDS: Final = 1.0
_MIN_EXTERNAL_CALL_SECONDS: Final = 0.005
_MAX_EXTERNAL_CALL_SECONDS: Final = 0.5


@dataclass(frozen=True, slots=True, kw_only=True)
class Settings:
    sender_email: str = "shop@example.com"
    payment_gateway_url: str = "https://payments.example.com"


# ── Store ─────────────────────────────────────────────────
@dataclass(slots=True)
class Store:
    """Customers, products and orders of the running process, seeded with three customers and a product."""

    customers_by_key: MutableMapping[str, Customer] = field(default_factory=dict)
    products: MutableMapping[str, Product] = field(default_factory=dict)
    orders: MutableMapping[str, Order] = field(default_factory=dict)
    audit: MutableSequence[tuple[str, str]] = field(default_factory=list)


@dataclass(slots=True)
class UnitOfWork:
    """The writes of one transaction over the store: reads see them, and the store gets them on commit."""

    store: Store
    products: MutableMapping[str, Product] = field(default_factory=dict)
    orders: MutableMapping[str, Order] = field(default_factory=dict)

    def product(self, sku: str) -> Product:
        return self.products.get(sku) or self.store.products[sku]

    def order(self, order_id: str) -> Order:
        return self.orders.get(order_id) or self.store.orders[order_id]

    def commit(self) -> None:
        self.store.products.update(self.products)
        self.store.orders.update(self.orders)


@dataclass(slots=True)
class AuditTrail:
    """The audit records of one message, they reach the store when the message is handled."""

    records: MutableSequence[tuple[str, str]] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class Email:
    to: str
    subject: str


class MailQueue:
    """The emails waiting to be sent: an effect only queues its email, and the mail sender sends it in the background."""

    def __init__(self) -> None:
        self._queue: Final[Queue[Email]] = Queue()

    def put(self, email: Email) -> None:
        self._queue.put_nowait(email)

    async def get(self) -> Email:
        return await self._queue.get()


class MailSender:
    def __init__(self, sender: str, queue: MailQueue) -> None:
        self._sender: Final = sender
        self._queue: Final = queue

    async def run(self) -> None:
        while True:
            email = await self._queue.get()
            _logger.debug("Email from %s to %s: %s", self._sender, email.to, email.subject)


@dataclass(frozen=True, slots=True)
class PaymentSession:
    """A session with the payment gateway for one charge."""

    gateway_url: str


# ── Dependencies ──────────────────────────────────────────
@dependency
async def store() -> Store:
    seeded = Store()
    seeded.customers_by_key["alice-key"] = Customer(id="alice", email="alice@example.com", is_staff=False)
    seeded.customers_by_key["bob-key"] = Customer(id="bob", email="bob@example.com", is_staff=True)
    seeded.customers_by_key["carol-key"] = Customer(id="carol", email="carol@example.com", is_staff=False)
    seeded.products[TEA.sku] = TEA
    return seeded


@dependency(lifetime=EffectDependencyLifetime.TRANSACTION)
async def unit_of_work(store: Store) -> AsyncGenerator[UnitOfWork]:
    """An error of the transaction is raised at the yield and discards its writes."""
    work = UnitOfWork(store)
    yield work
    work.commit()


@dependency(lifetime=EffectDependencyLifetime.MESSAGE)
async def audit_trail(store: Store) -> AsyncGenerator[AuditTrail]:
    trail = AuditTrail()
    yield trail
    store.audit.extend(trail.records)


@dependency
async def mail_queue() -> MailQueue:
    return MailQueue()


# A service runs while the application runs, and only other services can take it.
@dependency(lifetime=EffectDependencyLifetime.SERVICE)
async def mail_sender(settings: Settings, queue: MailQueue) -> AsyncGenerator[MailSender]:
    sender = MailSender(settings.sender_email, queue)
    task = create_task(sender.run())
    yield sender
    task.cancel()
    with suppress(CancelledError):
        await task


@dependency(lifetime=EffectDependencyLifetime.EFFECT)
async def payment_session(settings: Settings) -> AsyncGenerator[PaymentSession]:
    _logger.debug("Connected to %s", settings.payment_gateway_url)
    yield PaymentSession(settings.payment_gateway_url)
    _logger.debug("Disconnected from %s", settings.payment_gateway_url)


# ── Middlewares ───────────────────────────────────────────
@effect_middleware
async def log_slow_effects(effect_call: EffectCall, call_next: CallNext) -> object:
    started = perf_counter()
    try:
        return await call_next()
    finally:
        elapsed = perf_counter() - started
        if elapsed > _SLOW_EFFECT_SECONDS:
            _logger.warning("%s took %.1f s", type(effect_call.effect).__name__, elapsed)


# ── Customers and products ────────────────────────────────
@effect_handler
async def handle_find_customer(store: Store, effect: FindCustomerEffect) -> Customer | None:
    return store.customers_by_key.get(effect.api_key)


@effect_handler
async def handle_get_product(store: Store, effect: GetProductEffect) -> Product | None:
    return store.products.get(effect.sku)


@effect_handler
async def handle_list_products(store: Store, effect: ListProductsEffect) -> Sequence[Product]:
    return list(store.products.values())


@effect_handler
async def handle_save_product(work: UnitOfWork, effect: SaveProductEffect) -> None:
    work.products[effect.product.sku] = effect.product


@effect_handler
async def handle_reserve_stock(work: UnitOfWork, effect: ReserveStockEffect) -> bool:
    product = work.product(effect.sku)
    if product.stock < effect.quantity:
        return False
    work.products[product.sku] = replace(product, stock=product.stock - effect.quantity)
    return True


@effect_handler
async def handle_release_stock(work: UnitOfWork, effect: ReleaseStockEffect) -> None:
    product = work.product(effect.sku)
    work.products[product.sku] = replace(product, stock=product.stock + effect.quantity)


# ── Orders ────────────────────────────────────────────────
@effect_handler
async def handle_create_order(work: UnitOfWork, effect: CreateOrderEffect, effect_id: EffectId) -> Order:
    order = Order(
        id=effect_id,
        customer_id=effect.customer.id,
        customer_email=effect.customer.email,
        sku=effect.sku,
        quantity=effect.quantity,
        total=effect.total,
        status=OrderStatus.PLACED,
    )
    work.orders[order.id] = order
    return order


@effect_handler
async def handle_get_order(store: Store, effect: GetOrderEffect) -> Order | None:
    return store.orders.get(effect.order_id)


@effect_handler
async def handle_set_order_status(work: UnitOfWork, effect: SetOrderStatusEffect) -> Order:
    order = replace(work.order(effect.order_id), status=effect.status)
    work.orders[order.id] = order
    return order


# ── External services ─────────────────────────────────────
# The services answer in from 5 to 500 ms, uniformly on the log scale: the durations of the operations spread over
# the buckets of the dashboard, and none is slow enough for `log_slow_effects`.
async def _call_external_service() -> None:
    low = log(_MIN_EXTERNAL_CALL_SECONDS)
    high = log(_MAX_EXTERNAL_CALL_SECONDS)
    await sleep(exp(uniform(low, high)))  # noqa: S311 - a delay needs no secure randomness


@effect_handler
async def handle_charge_card(session: PaymentSession, effect: ChargeCardEffect, effect_id: EffectId) -> str:
    await _call_external_service()
    _logger.debug("Charged %s for order %s at %s", effect.amount, effect.order_id, session.gateway_url)
    return f"payment-{effect_id}"


@effect_handler
async def handle_book_shipment(effect: BookShipmentEffect, effect_id: EffectId) -> str:
    await _call_external_service()
    _logger.debug("Booked a shipment of order %s", effect.order_id)
    return f"parcel-{effect_id}"


@effect_handler
async def handle_send_email(queue: MailQueue, effect: SendEmailEffect) -> None:
    await _call_external_service()
    queue.put(Email(effect.to, effect.subject))


@effect_handler
async def handle_record_audit(trail: AuditTrail, effect: RecordAuditEffect) -> None:
    trail.records.append((effect.customer_id, effect.message))
