"""Effects of the shop. The business logic yields them, the handlers in `infrastructure.py` run them."""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal

from fidem import DatabaseReadEffect, DatabaseWriteEffect, ExternalWriteEffect, InternalEffect, effect

from examples.shop.domain import Customer, Order, OrderStatus, Product

__all__ = [
    "BookShipmentEffect",
    "ChargeCardEffect",
    "CreateOrderEffect",
    "FindCustomerEffect",
    "GetOrderEffect",
    "GetProductEffect",
    "ListProductsEffect",
    "RecordAuditEffect",
    "ReleaseStockEffect",
    "ReserveStockEffect",
    "SaveProductEffect",
    "SendEmailEffect",
    "SetOrderStatusEffect",
]


# ── Customers ─────────────────────────────────────────────
@effect("find_customer")
@dataclass(frozen=True, slots=True)
class FindCustomerEffect(DatabaseReadEffect[Customer | None]):
    api_key: str


# ── Products ──────────────────────────────────────────────
@effect("get_product")
@dataclass(frozen=True, slots=True)
class GetProductEffect(DatabaseReadEffect[Product | None]):
    sku: str


@effect("list_products")
@dataclass(frozen=True, slots=True)
class ListProductsEffect(DatabaseReadEffect[Sequence[Product]]):
    pass


@effect("save_product")
@dataclass(frozen=True, slots=True)
class SaveProductEffect(DatabaseWriteEffect[None]):
    product: Product


@effect("reserve_stock")
@dataclass(frozen=True, slots=True)
class ReserveStockEffect(DatabaseWriteEffect[bool]):
    """Takes the quantity from the stock, `False` when the stock has less and nothing is taken."""

    sku: str
    quantity: int


@effect("release_stock")
@dataclass(frozen=True, slots=True)
class ReleaseStockEffect(DatabaseWriteEffect[None]):
    sku: str
    quantity: int


# ── Orders ────────────────────────────────────────────────
@effect("create_order")
@dataclass(frozen=True, slots=True)
class CreateOrderEffect(DatabaseWriteEffect[Order]):
    """The id of the order comes from the id of the effect, so a retry returns the order its first attempt created."""

    customer: Customer
    sku: str
    quantity: int
    total: Decimal


@effect("get_order")
@dataclass(frozen=True, slots=True)
class GetOrderEffect(DatabaseReadEffect[Order | None]):
    order_id: str


@effect("set_order_status")
@dataclass(frozen=True, slots=True)
class SetOrderStatusEffect(DatabaseWriteEffect[Order]):
    order_id: str
    status: OrderStatus


# ── External services ─────────────────────────────────────
@effect("charge_card")
@dataclass(frozen=True, slots=True)
class ChargeCardEffect(ExternalWriteEffect[str]):
    """Returns the id of the payment, a retry with the same effect id charges once."""

    order_id: str
    amount: Decimal


@effect("book_shipment")
@dataclass(frozen=True, slots=True)
class BookShipmentEffect(ExternalWriteEffect[str]):
    """Returns the tracking number of the parcel."""

    order_id: str


@effect("send_email")
@dataclass(frozen=True, slots=True)
class SendEmailEffect(ExternalWriteEffect[None]):
    to: str
    subject: str


# ── Audit ─────────────────────────────────────────────────
@effect("record_audit")
@dataclass(frozen=True, slots=True)
class RecordAuditEffect(InternalEffect[None]):
    customer_id: str
    message: str
