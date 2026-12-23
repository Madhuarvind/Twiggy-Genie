import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from backend.commerce import CommerceError
from backend.guardrails import find_allergen_conflicts, is_dish_allowed_for_diet, normalize_allergen, normalize_diet, parse_allergens
from backend.models import Dish, Restaurant, User

# In-memory store for collaborative group ordering sessions
_GROUP_SESSIONS: dict[str, dict[str, Any]] = {}


def create_group_session(db: Session, host: User, *, restaurant_id: str) -> dict[str, Any]:
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id.strip()).first()
    if not rest:
        raise CommerceError(404, f"Restaurant '{restaurant_id}' not found.")
    if not rest.is_open:
        raise CommerceError(400, f"Restaurant '{rest.name}' is currently closed.")

    code = f"GRP-{uuid.uuid4().hex[:6].upper()}"
    session = {
        "code": code,
        "host_user_id": host.id,
        "host_name": host.name,
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "city": rest.city,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "items": [],
    }
    _GROUP_SESSIONS[code] = session
    return serialize_group_session(session)


def get_group_session(code: str) -> dict[str, Any]:
    session = _GROUP_SESSIONS.get(code.strip().upper())
    if not session:
        raise CommerceError(404, f"Group order '{code}' not found.")
    return serialize_group_session(session)


def add_group_item(
    db: Session,
    *,
    code: str,
    member_name: str,
    member_diet: str,
    member_allergens: list[str],
    dish_id: str,
    quantity: int = 1,
) -> dict[str, Any]:
    session = _GROUP_SESSIONS.get(code.strip().upper())
    if not session:
        raise CommerceError(404, f"Group order '{code}' not found.")
    if quantity < 1:
        raise CommerceError(400, "Quantity must be at least 1.")

    dish = db.query(Dish).filter(Dish.id == dish_id.strip()).first()
    if not dish:
        raise CommerceError(404, f"Dish '{dish_id}' not found.")
    if dish.restaurant_id != session["restaurant_id"]:
        raise CommerceError(400, f"Dish '{dish.name}' does not belong to {session['restaurant_name']}.")

    clean_diet = normalize_diet(member_diet)
    clean_allergens = [normalize_allergen(a) for a in member_allergens if a.strip()]
    if not is_dish_allowed_for_diet(dish.veg_type, dish.jain_friendly, clean_diet):
        raise CommerceError(400, f"Member diet guardrail: '{dish.name}' is not compatible with {clean_diet}.")
    conflicts = find_allergen_conflicts(parse_allergens(dish.allergens_json), clean_allergens)
    if conflicts:
        raise CommerceError(400, f"Member allergen guardrail: '{dish.name}' contains {', '.join(conflicts)}.")

    session["items"].append(
        {
            "id": uuid.uuid4().hex[:8],
            "member_name": member_name.strip() or "Friend",
            "member_diet": clean_diet,
            "dish_id": dish.id,
            "dish_name": dish.name,
            "unit_price": dish.price,
            "quantity": quantity,
            "line_total": dish.price * quantity,
        }
    )
    return serialize_group_session(session)


def serialize_group_session(session: dict[str, Any]) -> dict[str, Any]:
    by_member: dict[str, int] = {}
    total = 0
    for item in session["items"]:
        by_member[item["member_name"]] = by_member.get(item["member_name"], 0) + item["line_total"]
        total += item["line_total"]
    return {
        **session,
        "total_amount": total,
        "member_splits": [{"member_name": k, "amount": v} for k, v in by_member.items()],
    }
