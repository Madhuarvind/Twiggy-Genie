from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(120), default="Twiggy User")
    city: Mapped[str] = mapped_column(String(64), default="Bengaluru")
    address: Mapped[str] = mapped_column(String(255), default="Indiranagar, Bengaluru")
    lat: Mapped[float] = mapped_column(Float, default=12.9716)
    lng: Mapped[float] = mapped_column(Float, default=77.5946)
    diet: Mapped[str] = mapped_column(String(32), default="veg")
    allergens_json: Mapped[str] = mapped_column(Text, default="[]")
    default_budget: Mapped[int] = mapped_column(Integer, default=500)
    is_eval: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    cart: Mapped["Cart"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    orders: Mapped[list["Order"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Restaurant(Base):
    __tablename__ = "restaurants"

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    city: Mapped[str] = mapped_column(String(64), index=True)
    cuisine: Mapped[str] = mapped_column(String(80), index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    rating: Mapped[float] = mapped_column(Float, index=True)
    open_hours: Mapped[str] = mapped_column(String(32))
    is_open: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    price_band: Mapped[int] = mapped_column(Integer, default=2)

    dishes: Mapped[list["Dish"]] = relationship(back_populates="restaurant", cascade="all, delete-orphan")


class Dish(Base):
    __tablename__ = "dishes"

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(String(16), ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(String(180), index=True)
    veg_type: Mapped[str] = mapped_column(String(16), index=True)
    jain_friendly: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    spice_level: Mapped[int] = mapped_column(Integer, default=2)
    allergens_json: Mapped[str] = mapped_column(Text, default="[]")
    price: Mapped[int] = mapped_column(Integer, index=True)
    prep_minutes: Mapped[int] = mapped_column(Integer, default=15)
    rating: Mapped[float] = mapped_column(Float, default=4.0)

    restaurant: Mapped["Restaurant"] = relationship(back_populates="dishes")


class Cart(Base):
    __tablename__ = "carts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), unique=True, index=True)
    restaurant_id: Mapped[str | None] = mapped_column(String(16), ForeignKey("restaurants.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user: Mapped["User"] = relationship(back_populates="cart")
    items: Mapped[list["CartItem"]] = relationship(back_populates="cart", cascade="all, delete-orphan")


class CartItem(Base):
    __tablename__ = "cart_items"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    cart_id: Mapped[str] = mapped_column(String(64), ForeignKey("carts.id"), index=True)
    dish_id: Mapped[str] = mapped_column(String(16), ForeignKey("dishes.id"))
    quantity: Mapped[int] = mapped_column(Integer, default=1)

    cart: Mapped["Cart"] = relationship(back_populates="items")
    dish: Mapped["Dish"] = relationship()


class OrderConfirmation(Base):
    __tablename__ = "order_confirmations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    cart_version: Mapped[int] = mapped_column(Integer)
    restaurant_id: Mapped[str] = mapped_column(String(16))
    total_amount: Mapped[int] = mapped_column(Integer)
    items_snapshot_json: Mapped[str] = mapped_column(Text)
    high_value_required: Mapped[bool] = mapped_column(Boolean, default=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    restaurant_id: Mapped[str] = mapped_column(String(16), ForeignKey("restaurants.id"))
    restaurant_name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(32), default="PLACED", index=True)
    total_amount: Mapped[int] = mapped_column(Integer)
    eta_minutes: Mapped[int] = mapped_column(Integer)
    delivery_address: Mapped[str] = mapped_column(String(255))
    items_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user: Mapped["User"] = relationship(back_populates="orders")



class GroupOrder(Base):
    __tablename__ = "group_orders"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    host_user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    host_name: Mapped[str] = mapped_column(String(120))
    restaurant_id: Mapped[str] = mapped_column(String(16), ForeignKey("restaurants.id"))
    restaurant_name: Mapped[str] = mapped_column(String(160))
    city: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    items: Mapped[list["GroupOrderItem"]] = relationship(back_populates="group_order", cascade="all, delete-orphan")


class GroupOrderItem(Base):
    __tablename__ = "group_orders_items"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    group_code: Mapped[str] = mapped_column(String(32), ForeignKey("group_orders.code"), index=True)
    added_by_user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"))
    member_name: Mapped[str] = mapped_column(String(80))
    member_diet: Mapped[str] = mapped_column(String(32))
    dish_id: Mapped[str] = mapped_column(String(16), ForeignKey("dishes.id"))
    dish_name: Mapped[str] = mapped_column(String(180))
    unit_price: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    group_order: Mapped["GroupOrder"] = relationship(back_populates="items")


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    event_type: Mapped[str] = mapped_column(String(48), index=True)  # tool_call, guardrail_block, order_placed
    name: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(32))  # ok, blocked, error
    duration_ms: Mapped[float] = mapped_column(Float, default=0.0)
    detail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
