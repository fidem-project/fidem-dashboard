"""Customers, products and orders of the shop, and the errors its business logic raises."""

from dataclasses import dataclass
from decimal import Decimal
from enum import Enum

__all__ = [
    "ConflictError",
    "Customer",
    "NotAuthenticatedError",
    "NotStaffError",
    "Order",
    "OrderNotFoundError",
    "OrderStatus",
    "Product",
    "ShopError",
    "StaffMember",
    "UnknownProductError",
]


@dataclass(frozen=True, slots=True)
class Customer:
    id: str
    email: str
    is_staff: bool


@dataclass(frozen=True, slots=True)
class StaffMember:
    """A customer who manages the catalog."""

    customer_id: str


@dataclass(frozen=True, slots=True)
class Product:
    sku: str
    name: str
    price: Decimal
    stock: int


class OrderStatus(Enum):
    PLACED = "placed"
    PAID = "paid"
    SHIPPED = "shipped"
    CANCELLED = "cancelled"


@dataclass(frozen=True, slots=True)
class Order:
    id: str
    customer_id: str
    customer_email: str
    sku: str
    quantity: int
    total: Decimal
    status: OrderStatus


class ShopError(Exception):
    pass


class ConflictError(ShopError):
    """A concurrent write changed what the handler read, so another attempt may pass. The store in memory never raises it."""


class NotAuthenticatedError(ShopError):
    pass


class NotStaffError(ShopError):
    pass


class UnknownProductError(ShopError):
    def __init__(self, sku: str) -> None:
        super().__init__(f"No product {sku}")


class OrderNotFoundError(ShopError):
    def __init__(self, order_id: str) -> None:
        super().__init__(f"No order {order_id}")
