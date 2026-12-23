import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from backend.commerce import CommerceError
from backend.guardrails import (
    find_allergen_conflicts,
    is_dish_allowed_for_diet,
    normalize_allergen,
    normalize_diet,
    parse_allergens,
)
from backend.models import Dish, GroupOrder, GroupOrderItem, Restaurant, User

GROUP_TTL_HOURS = 2


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def create_group_session(db: Session, host: User, *, restaurant_id: str) -> dict[str, Any]:
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id.strip()).first()
    if not rest:
        raise CommerceError(404, f"Restaurant '{restaurant_id}' not found.")
    if not rest.is_open:
        raise CommerceError(400, f"Restaurant '{rest.name}' is currently closed.")

    code = f"GRP-{secrets.token_hex(4).upper()}"
    now = datetime.now(timezone.utc)
    group = GroupOrder(
        code=code,
        host_user_id=host.id,
        host_name=host.name,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        city=rest.city,
        expires_at=now + timedelta(hours=GROUP_TTL_HOURS),
        created_at=now,
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    return serialize_group_session(db, group)


def get_group_session(db: Session, code: str) -> dict[str, Any]:
    group = db.query(GroupOrder).filter(GroupOrder.code == code.strip().upper()).first()
    if not group:
        raise CommerceError(404, f"Group order '{code}' not found.")
    if _ensure_utc(group.expires_at) < datetime.now(timezone.utc):
        raise CommerceError(400, f"Group order '{group.code}' has expired.")
    return serialize_group_session(db, group)


def add_group_item(
    db: Session,
    *,
    user: User,
    code: str,
    member_name: str,
    member_diet: str,
    member_allergens: list[str],
    dish_id: str,
    quantity: int = 1,
) -> dict[str, Any]:
    group = db.query(GroupOrder).filter(GroupOrder.code == code.strip().upper()).first()
    if not group:
        raise CommerceError(404, f"Group order '{code}' not found.")
    if _ensure_utc(group.expires_at) < datetime.now(timezone.utc):
        raise CommerceError(400, f"Group order '{group.code}' has expired.")
    if quantity < 1:
        raise CommerceError(400, "Quantity must be at least 1.")

    rest = db.query(Restaurant).filter(Restaurant.id == group.restaurant_id).first()
    if not rest or not rest.is_open:
        raise CommerceError(400, f"Restaurant '{group.restaurant_name}' is currently closed.")

    dish = db.query(Dish).filter(Dish.id == dish_id.strip()).first()
    if not dish:
        raise CommerceError(404, f"Dish '{dish_id}' not found.")
    if dish.restaurant_id != group.restaurant_id:
        raise CommerceError(400, f"Dish '{dish.name}' does not belong to {group.restaurant_name}.")

    clean_diet = normalize_diet(member_diet)
    clean_allergens = [normalize_allergen(a) for a in member_allergens if a.strip()]
    if not is_dish_allowed_for_diet(dish.veg_type, dish.jain_friendly, clean_diet):
        raise CommerceError(400, f"Member diet guardrail: '{dish.name}' is not compatible with {clean_diet}.")
    conflicts = find_allergen_conflicts(parse_allergens(dish.allergens_json), clean_allergens)
    if conflicts:
        raise CommerceError(400, f"Member allergen guardrail: '{dish.name}' contains {', '.join(conflicts)}.")

    db.add(
        GroupOrderItem(
            id=f"gi_{uuid.uuid4().hex[:12]}",
            group_code=group.code,
            added_by_user_id=user.id,
            member_name=member_name.strip() or user.name,
            member_diet=clean_diet,
            dish_id=dish.id,
            dish_name=dish.name,
            unit_price=dish.price,
            quantity=quantity,
        )
    )
    db.commit()
    db.refresh(group)
    return serialize_group_session(db, group)


def serialize_group_session(db: Session, group: GroupOrder) -> dict[str, Any]:
    items = (
        db.query(GroupOrderItem)
        .filter(GroupOrderItem.group_code == group.code)
        .order_by(GroupOrderItem.created_at.asc())
        .all()
    )
    by_member: dict[str, int] = {}
    total = 0
    items_out = []
    for item in items:
        line_total = item.unit_price * item.quantity
        by_member[item.member_name] = by_member.get(item.member_name, 0) + line_total
        total += line_total
        items_out.append(
            {
                "id": item.id,
                "member_name": item.member_name,
                "member_diet": item.member_diet,
                "added_by_user_id": item.added_by_user_id,
                "dish_id": item.dish_id,
                "dish_name": item.dish_name,
                "unit_price": item.unit_price,
                "quantity": item.quantity,
                "line_total": line_total,
            }
        )

    return {
        "code": group.code,
        "host_name": group.host_name,
        "restaurant_id": group.restaurant_id,
        "restaurant_name": group.restaurant_name,
        "city": group.city,
        "expires_at": _ensure_utc(group.expires_at).isoformat(),
        "items": items_out,
        "total_amount": total,
        "member_splits": [{"member_name": k, "amount": v} for k, v in by_member.items()],
    }


def remove_group_item(db: Session, *, user: User, code: str, item_id: str) -> dict[str, Any]:
    group = db.query(GroupOrder).filter(GroupOrder.code == code.strip().upper()).first()
    if not group:
        raise CommerceError(404, f"Group order '{code}' not found.")
    item = (
        db.query(GroupOrderItem)
        .filter(GroupOrderItem.id == item_id.strip(), GroupOrderItem.group_code == group.code)
        .first()
    )
    if not item:
        raise CommerceError(404, f"Group item '{item_id}' not found.")
    if item.added_by_user_id != user.id and group.host_user_id != user.id:
        raise CommerceError(403, "Only the item owner or group host can remove this item.")
    db.delete(item)
    db.commit()
    db.refresh(group)
    return serialize_group_session(db, group)


def close_group_session(db: Session, *, user: User, code: str) -> dict[str, Any]:
    group = db.query(GroupOrder).filter(GroupOrder.code == code.strip().upper()).first()
    if not group:
        raise CommerceError(404, f"Group order '{code}' not found.")
    if group.host_user_id != user.id:
        raise CommerceError(403, "Only the group host can close this group order.")
    db.delete(group)
    db.commit()
    return {"code": group.code, "status": "closed"}
