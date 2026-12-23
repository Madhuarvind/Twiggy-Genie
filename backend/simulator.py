import asyncio
from datetime import datetime, timezone
from typing import Any

from backend.commerce import ORDER_STAGES, _serialize_order
from backend.config import get_settings
from backend.database import SessionLocal
from backend.models import Order

settings = get_settings()

# In-memory subscriber queues for live SSE order updates
_order_subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = {}


def subscribe_order(order_id: str) -> asyncio.Queue[dict[str, Any]]:
    q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    _order_subscribers.setdefault(order_id, set()).add(q)
    return q


def unsubscribe_order(order_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
    subs = _order_subscribers.get(order_id)
    if subs:
        subs.discard(q)
        if not subs:
            _order_subscribers.pop(order_id, None)


def publish_order_update(order_payload: dict[str, Any]) -> None:
    order_id = order_payload["order_id"]
    for q in list(_order_subscribers.get(order_id, ())):
        try:
            q.put_nowait(order_payload)
        except asyncio.QueueFull:
            pass


def advance_orders_once() -> int:
    db = SessionLocal()
    advanced = 0
    try:
        active_orders = (
            db.query(Order)
            .filter(Order.status.in_(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"]))
            .all()
        )
        now = datetime.now(timezone.utc)
        for order in active_orders:
            updated = order.updated_at
            if updated.tzinfo is None:
                updated = updated.replace(tzinfo=timezone.utc)
            if (now - updated).total_seconds() < settings.order_tick_seconds:
                continue
            try:
                idx = ORDER_STAGES.index(order.status)
            except ValueError:
                continue
            if idx + 1 < len(ORDER_STAGES):
                order.status = ORDER_STAGES[idx + 1]
                order.updated_at = now
                if order.status == "DELIVERED":
                    order.eta_minutes = 0
                else:
                    order.eta_minutes = max(2, order.eta_minutes - 5)
                db.commit()
                db.refresh(order)
                publish_order_update(_serialize_order(order))
                advanced += 1
        return advanced
    finally:
        db.close()


async def order_simulator_loop(stop_event: asyncio.Event) -> None:
    while not stop_event.is_set():
        try:
            await asyncio.to_thread(advance_orders_once)
        except Exception:
            pass
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=max(2, settings.order_tick_seconds // 2))
        except asyncio.TimeoutError:
            continue
