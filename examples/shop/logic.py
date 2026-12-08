"""The business logic of the shop: messages, guards, middlewares and their handlers.

A customer places an order, pays for it or cancels it, and a staff member adds products. The events of an order go
through the outbox: the stock is reserved, the customer gets emails, and a paid order is shipped. An order without
stock is cancelled.
"""

from collections.abc import Sequence
from dataclasses import dataclass, field
from decimal import Decimal

from fidem import (
    AtomicEffectful,
    Command,
    Effectful,
    Event,
    MessageId,
    MessageMiddlewareEffectful,
    Proceed,
    Query,
    QueryEffect,
    QueryEffectful,
    StagedEffectful,
    WriteTransaction,
    WriteTransactionEffect,
    WriteTransactionEffectful,
    command,
    command_handler,
    event,
    event_handler,
    guard,
    guard_input,
    middleware,
    query,
    query_handler,
)

from examples.shop.domain import (
    ConflictError,
    Customer,
    NotAuthenticatedError,
    NotStaffError,
    Order,
    OrderNotFoundError,
    OrderStatus,
    Product,
    StaffMember,
    UnknownProductError,
)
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
    "AddProductCommand",
    "ApiKey",
    "CancelOrderCommand",
    "GetOrderQuery",
    "ListProductsQuery",
    "OrderCancelled",
    "OrderPaid",
    "OrderPlaced",
    "OrderShipped",
    "OutOfStock",
    "PayOrderCommand",
    "PlaceOrderCommand",
    "retry_on_conflict",
]


# ── Messages ──────────────────────────────────────────────
@command("add_product")
@dataclass(frozen=True, slots=True)
class AddProductCommand(Command[None]):
    """Adds a product to the catalog or replaces the one with the same SKU."""

    product: Product


@command("place_order")
@dataclass(frozen=True, slots=True)
class PlaceOrderCommand(Command[Order]):
    sku: str
    quantity: int


@command("pay_order")
@dataclass(frozen=True, slots=True)
class PayOrderCommand(Command[Order]):
    order_id: str


@command("cancel_order")
@dataclass(frozen=True, slots=True)
class CancelOrderCommand(Command[Order]):
    order_id: str


@query("list_products")
@dataclass(frozen=True, slots=True)
class ListProductsQuery(Query[Sequence[Product]]):
    pass


@query("get_order")
@dataclass(frozen=True, slots=True)
class GetOrderQuery(Query[Order]):
    order_id: str


@event("order_placed")
@dataclass(frozen=True, slots=True)
class OrderPlaced(Event):
    order: Order


@event("out_of_stock")
@dataclass(frozen=True, slots=True)
class OutOfStock(Event):
    order: Order


@event("order_paid")
@dataclass(frozen=True, slots=True)
class OrderPaid(Event):
    order: Order
    payment_id: str


@event("order_shipped")
@dataclass(frozen=True, slots=True)
class OrderShipped(Event):
    order: Order
    tracking_number: str


@event("order_cancelled")
@dataclass(frozen=True, slots=True)
class OrderCancelled(Event):
    order: Order


# ── Guards ────────────────────────────────────────────────
# The API passes the key of each request apart from the message, `None` when the request has none.
@guard_input("api_key")
@dataclass(frozen=True, slots=True)
class ApiKey:
    raw: str | None = field(repr=False)


@guard
def current_customer(key: ApiKey) -> Effectful[Customer, QueryEffect]:
    """The customer the key of the request belongs to."""
    if key.raw is None:
        raise NotAuthenticatedError
    customer = yield from FindCustomerEffect(key.raw)
    if customer is None:
        raise NotAuthenticatedError
    return customer


@guard
def staff_member(customer: Customer) -> StaffMember:
    """Lets only the staff manage the catalog."""
    if not customer.is_staff:
        raise NotStaffError
    return StaffMember(customer.id)


# ── Middlewares ───────────────────────────────────────────
# Each attempt runs the handler anew with the same effect ids, so the writes stay idempotent.
@middleware
def retry_on_conflict() -> MessageMiddlewareEffectful[object]:
    """Runs the handler up to three times while a concurrent write conflicts with it."""
    for _ in range(2):
        try:
            return (yield from Proceed())
        except ConflictError:
            pass
    return (yield from Proceed())


@middleware
def audit(customer: Customer, message_id: MessageId) -> MessageMiddlewareEffectful[object]:
    """Records which customer sent the message before it runs."""
    yield from RecordAuditEffect(customer.id, message_id)
    return (yield from Proceed())


# ── Catalog ───────────────────────────────────────────────
# An atomic handler without reads is a plain function that returns its write.
@command_handler
def add_product(staff: StaffMember, command: AddProductCommand) -> SaveProductEffect:
    return SaveProductEffect(command.product)


@query_handler
def list_products(query: ListProductsQuery) -> QueryEffectful[Sequence[Product]]:
    return (yield from ListProductsEffect())


# ── Orders ────────────────────────────────────────────────
@WriteTransaction
def record_order(customer: Customer, product: Product, quantity: int) -> WriteTransactionEffectful[Order, OrderPlaced]:
    order = yield from CreateOrderEffect(customer, product.sku, quantity, product.price * Decimal(quantity))
    yield from OrderPlaced(order)
    return order


# The stock is reserved by the handler of the event, so placing an order does not wait for the warehouse.
@command_handler(middlewares=[retry_on_conflict, audit])
def place_order(customer: Customer, command: PlaceOrderCommand) -> AtomicEffectful[Order, OrderPlaced]:
    product = yield from GetProductEffect(command.sku)
    if product is None:
        raise UnknownProductError(command.sku)
    return record_order(customer, product, command.quantity)


@WriteTransaction
def mark_paid(order: Order, payment_id: str) -> WriteTransactionEffectful[Order, OrderPaid]:
    paid = yield from SetOrderStatusEffect(order.id, OrderStatus.PAID)
    yield from OrderPaid(paid, payment_id)
    return paid


# A staged handler charges the card outside of a transaction and records the payment after it.
@command_handler(middlewares=[retry_on_conflict, audit])
def pay_order(customer: Customer, command: PayOrderCommand) -> StagedEffectful[Order, OrderPaid]:
    order = yield from own_order(customer, command.order_id)
    payment_id = yield from ChargeCardEffect(order.id, order.total)
    return (yield from mark_paid(order, payment_id))


@WriteTransaction
def cancel_reserved_order(order: Order) -> WriteTransactionEffectful[Order, OrderCancelled]:
    yield from ReleaseStockEffect(order.sku, order.quantity)
    cancelled = yield from SetOrderStatusEffect(order.id, OrderStatus.CANCELLED)
    yield from OrderCancelled(cancelled)
    return cancelled


@command_handler(middlewares=[retry_on_conflict, audit])
def cancel_order(customer: Customer, command: CancelOrderCommand) -> AtomicEffectful[Order, OrderCancelled]:
    order = yield from own_order(customer, command.order_id)
    return cancel_reserved_order(order)


@query_handler
def get_order(customer: Customer, query: GetOrderQuery) -> QueryEffectful[Order]:
    return (yield from own_order(customer, query.order_id))


def own_order(customer: Customer, order_id: str) -> Effectful[Order, GetOrderEffect]:
    """Another customer's order is not found, so its id tells nothing."""
    order = yield from GetOrderEffect(order_id)
    if order is None or order.customer_id != customer.id:
        raise OrderNotFoundError(order_id)
    return order


# ── Events of an order ────────────────────────────────────
@WriteTransaction
def reserve_order_stock(order: Order) -> WriteTransactionEffectful[None, OutOfStock]:
    reserved = yield from ReserveStockEffect(order.sku, order.quantity)
    if not reserved:
        yield from OutOfStock(order)


@event_handler
def reserve_stock(event: OrderPlaced) -> WriteTransactionEffect[None, OutOfStock]:
    return reserve_order_stock(event.order)


@event_handler
def confirm_order(event: OrderPlaced) -> StagedEffectful[None]:
    yield from SendEmailEffect(event.order.customer_email, f"Order {event.order.id} is placed")


@WriteTransaction
def cancel_unreserved_order(order: Order) -> WriteTransactionEffectful[None, OrderCancelled]:
    cancelled = yield from SetOrderStatusEffect(order.id, OrderStatus.CANCELLED)
    yield from OrderCancelled(cancelled)


# Nothing was reserved for the order, so its cancellation releases no stock.
@event_handler
def cancel_unavailable_order(event: OutOfStock) -> WriteTransactionEffect[None, OrderCancelled]:
    return cancel_unreserved_order(event.order)


@WriteTransaction
def mark_shipped(order: Order, tracking_number: str) -> WriteTransactionEffectful[None, OrderShipped]:
    shipped = yield from SetOrderStatusEffect(order.id, OrderStatus.SHIPPED)
    yield from OrderShipped(shipped, tracking_number)


@event_handler
def ship_order(event: OrderPaid) -> StagedEffectful[None, OrderShipped]:
    tracking_number = yield from BookShipmentEffect(event.order.id)
    yield from mark_shipped(event.order, tracking_number)


@event_handler
def notify_shipment(event: OrderShipped) -> StagedEffectful[None]:
    yield from SendEmailEffect(
        event.order.customer_email, f"Order {event.order.id} is on its way: {event.tracking_number}"
    )


@event_handler
def notify_cancellation(event: OrderCancelled) -> StagedEffectful[None]:
    yield from SendEmailEffect(event.order.customer_email, f"Order {event.order.id} is cancelled")
