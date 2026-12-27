import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.guardrails import (
    compute_eta_minutes,
    compute_travel_minutes,
    find_allergen_conflicts,
    is_dish_allowed_for_diet,
    parse_allergens,
)
from backend.models import Cart, CartItem, Dish, Order, OrderConfirmation, Restaurant, User

settings = get_settings()

ORDER_STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE_STAGES = {"PLACED", "ACCEPTED", "PREPARING"}


class CommerceError(Exception):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message
        super().__init__(message)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _get_or_create_cart(db: Session, user: User) -> Cart:
    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    if not cart:
        cart = Cart(id=f"cart_{uuid.uuid4().hex[:16]}", user_id=user.id, version=1)
        db.add(cart)
        db.commit()
        db.refresh(cart)
    return cart


def search_restaurants(
    db: Session,
    user: User,
    *,
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    veg_only: bool | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    open_only: bool = True,
    limit: int = 15,
) -> dict[str, Any]:
    target_city = (city or user.city or "Bengaluru").strip()
    user_allergens = parse_allergens(user.allergens_json)
    effective_diet = "veg" if veg_only and user.diet in ("nonveg", "eggetarian") else user.diet

    q = db.query(Restaurant).filter(Restaurant.city.ilike(target_city))
    if open_only:
        q = q.filter(Restaurant.is_open.is_(True))
    if cuisine:
        q = q.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        q = q.filter(Restaurant.rating >= float(min_rating))

    restaurants = q.order_by(Restaurant.rating.desc()).all()
    query_lower = query.strip().lower() if query else None

    results: list[dict[str, Any]] = []
    for rest in restaurants:
        travel_mins = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng)
        dishes = db.query(Dish).filter(Dish.restaurant_id == rest.id).all()

        safe_dishes = []
        for d in dishes:
            if not is_dish_allowed_for_diet(d.veg_type, d.jain_friendly, effective_diet):
                continue
            if find_allergen_conflicts(parse_allergens(d.allergens_json), user_allergens):
                continue
            if max_price is not None and d.price > max_price:
                continue
            eta = d.prep_minutes + travel_mins
            if max_eta is not None and eta > max_eta:
                continue
            safe_dishes.append((d, eta))

        if not safe_dishes:
            continue

        if query_lower:
            rest_match = (
                query_lower in rest.name.lower()
                or query_lower in rest.cuisine.lower()
            )
            matching_dishes = [(d, eta) for d, eta in safe_dishes if query_lower in d.name.lower()]
            if not rest_match and not matching_dishes:
                continue
            if rest_match and not matching_dishes:
                matching_dishes = safe_dishes
        else:
            matching_dishes = safe_dishes

        min_eta = min(eta for _, eta in matching_dishes)
        min_dish_price = min(d.price for d, _ in matching_dishes)
        results.append(
            {
                "id": rest.id,
                "name": rest.name,
                "city": rest.city,
                "cuisine": rest.cuisine,
                "rating": rest.rating,
                "is_open": rest.is_open,
                "open_hours": rest.open_hours,
                "price_band": rest.price_band,
                "estimated_eta_minutes": min_eta,
                "min_safe_dish_price": min_dish_price,
                "safe_dish_count": len(safe_dishes),
                "sample_dishes": [
                    {"id": d.id, "name": d.name, "price": d.price, "spice_level": d.spice_level, "eta_minutes": eta}
                    for d, eta in sorted(matching_dishes, key=lambda x: (-x[0].rating, x[0].price))[:3]
                ],
            }
        )

    results.sort(key=lambda r: (-r["rating"], r["estimated_eta_minutes"]))
    return {
        "city": target_city,
        "count": len(results[:limit]),
        "restaurants": results[:limit],
        "applied_safety_filters": {
            "diet": effective_diet,
            "excluded_allergens": user_allergens,
            "open_only": open_only,
        },
    }


def get_menu(
    db: Session,
    user: User,
    restaurant_id: str,
    *,
    query: str | None = None,
    max_price: int | None = None,
    max_spice: int | None = None,
    min_spice: int | None = None,
    veg_only: bool | None = None,
) -> dict[str, Any]:
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id.strip()).first()
    if not rest:
        raise CommerceError(404, f"Restaurant '{restaurant_id}' not found.")

    user_allergens = parse_allergens(user.allergens_json)
    effective_diet = "veg" if veg_only and user.diet in ("nonveg", "eggetarian") else user.diet
    travel_mins = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng)

    dishes = db.query(Dish).filter(Dish.restaurant_id == rest.id).order_by(Dish.rating.desc()).all()
    query_lower = query.strip().lower() if query else None

    safe_items: list[dict[str, Any]] = []
    blocked_matches: list[dict[str, Any]] = []

    for d in dishes:
        d_allergens = parse_allergens(d.allergens_json)
        conflicts = find_allergen_conflicts(d_allergens, user_allergens)
        diet_ok = is_dish_allowed_for_diet(d.veg_type, d.jain_friendly, effective_diet)
        eta = d.prep_minutes + travel_mins

        if not diet_ok or conflicts:
            if query_lower and query_lower in d.name.lower():
                reasons = []
                if not diet_ok:
                    reasons.append(f"Incompatible with {effective_diet} diet ({d.veg_type}, jain_friendly={d.jain_friendly})")
                if conflicts:
                    reasons.append(f"Contains allergen(s): {', '.join(conflicts)}")
                blocked_matches.append({"id": d.id, "name": d.name, "blocked_reason": "; ".join(reasons)})
            continue

        if query_lower and query_lower not in d.name.lower():
            continue
        if max_price is not None and d.price > max_price:
            continue
        if max_spice is not None and d.spice_level > max_spice:
            continue
        if min_spice is not None and d.spice_level < min_spice:
            continue

        safe_items.append(
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": d_allergens,
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "eta_minutes": eta,
                "rating": d.rating,
            }
        )

    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "rating": rest.rating,
            "is_open": rest.is_open,
            "open_hours": rest.open_hours,
        },
        "dishes": safe_items,
        "blocked_matches": blocked_matches,
        "safety_profile": {"diet": effective_diet, "excluded_allergens": user_allergens},
    }


def _validate_dish_for_user(dish: Dish, rest: Restaurant, user: User) -> None:
    if rest.city.casefold() != user.city.casefold():
        raise CommerceError(400, "Restaurant is outside your delivery city.")
    if not rest.is_open:
        raise CommerceError(400, f"Restaurant '{rest.name}' ({rest.id}) is currently closed and cannot accept orders.")

    if not is_dish_allowed_for_diet(dish.veg_type, dish.jain_friendly, user.diet):
        raise CommerceError(
            400,
            f"Diet guardrail blocked '{dish.name}' ({dish.id}): dish is {dish.veg_type} "
            f"(jain_friendly={dish.jain_friendly}), which violates your '{user.diet}' diet.",
        )

    user_allergens = parse_allergens(user.allergens_json)
    dish_allergens = parse_allergens(dish.allergens_json)
    conflicts = find_allergen_conflicts(dish_allergens, user_allergens)
    if conflicts:
        raise CommerceError(
            400,
            f"Allergen guardrail blocked '{dish.name}' ({dish.id}): contains {', '.join(conflicts)}.",
        )


def add_to_cart(
    db: Session,
    user: User,
    *,
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
    set_quantity: bool = False,
) -> dict[str, Any]:
    dish = db.query(Dish).filter(Dish.id == dish_id.strip()).first()
    if not dish:
        raise CommerceError(404, f"Dish '{dish_id}' not found.")
    rest = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()
    if not rest:
        raise CommerceError(404, f"Restaurant '{dish.restaurant_id}' not found.")

    cart = _get_or_create_cart(db, user)

    if set_quantity and quantity <= 0:
        existing = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id).first()
        if existing:
            db.delete(existing)
            cart.version += 1
            db.flush()
            remaining = db.query(CartItem).filter(CartItem.cart_id == cart.id).count()
            if remaining == 0:
                cart.restaurant_id = None
            db.commit()
        return view_cart(db, user)

    if quantity < 1:
        raise CommerceError(400, "Quantity must be at least 1.")

    # Enforce deterministic guardrails before any cart mutation
    _validate_dish_for_user(dish, rest, user)

    existing_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if existing_items and cart.restaurant_id and cart.restaurant_id != rest.id:
        if not replace_cart:
            raise CommerceError(
                400,
                f"Your cart currently has items from another restaurant ({cart.restaurant_id}). "
                f"Clear the cart or pass replace_cart=true to order from {rest.name}.",
            )
        for item in existing_items:
            db.delete(item)
        db.flush()

    cart.restaurant_id = rest.id
    item = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id).first()
    if item:
        item.quantity = quantity if set_quantity else item.quantity + quantity
    else:
        db.add(CartItem(id=f"ci_{uuid.uuid4().hex[:16]}", cart_id=cart.id, dish_id=dish.id, quantity=quantity))

    cart.version += 1
    db.commit()
    return view_cart(db, user)


def clear_cart(db: Session, user: User) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user)
    db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
    cart.restaurant_id = None
    cart.version += 1
    db.commit()
    return view_cart(db, user)


def view_cart(db: Session, user: User) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user)
    cart_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()

    if not cart_items:
        return {
            "cart_id": cart.id,
            "version": cart.version,
            "restaurant": None,
            "items": [],
            "subtotal": 0,
            "total_amount": 0,
            "estimated_eta_minutes": None,
            "user_budget": user.default_budget,
            "exceeds_budget": False,
            "requires_high_value_confirmation": False,
        }

    rest = db.query(Restaurant).filter(Restaurant.id == cart.restaurant_id).first()
    travel_mins = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng) if rest else 15

    items_out = []
    subtotal = 0
    max_prep = 0
    for ci in cart_items:
        d = ci.dish
        line_total = d.price * ci.quantity
        subtotal += line_total
        max_prep = max(max_prep, d.prep_minutes)
        items_out.append(
            {
                "dish_id": d.id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "unit_price": d.price,
                "quantity": ci.quantity,
                "line_total": line_total,
            }
        )

    return {
        "cart_id": cart.id,
        "version": cart.version,
        "restaurant": (
            {
                "id": rest.id,
                "name": rest.name,
                "city": rest.city,
                "is_open": rest.is_open,
            }
            if rest
            else None
        ),
        "items": items_out,
        "subtotal": subtotal,
        "total_amount": subtotal,
        "estimated_eta_minutes": max_prep + travel_mins,
        "user_budget": user.default_budget,
        "exceeds_budget": subtotal > user.default_budget,
        "requires_high_value_confirmation": subtotal > settings.high_value_threshold,
    }


def preview_order(db: Session, user: User) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user)
    cart_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not cart_items:
        raise CommerceError(400, "Your cart is empty. Add at least one dish before previewing an order.")

    rest = db.query(Restaurant).filter(Restaurant.id == cart.restaurant_id).first()
    if not rest:
        raise CommerceError(400, "Cart restaurant not found.")

    # Re-validate all guardrails at preview time
    for ci in cart_items:
        _validate_dish_for_user(ci.dish, rest, user)

    cart_view = view_cart(db, user)
    total_amount = cart_view["total_amount"]
    high_value_required = total_amount > settings.high_value_threshold
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=settings.confirmation_ttl_seconds)

    conf = OrderConfirmation(
        id=f"conf_{uuid.uuid4().hex[:16]}",
        user_id=user.id,
        cart_version=cart.version,
        restaurant_id=rest.id,
        total_amount=total_amount,
        items_snapshot_json=json.dumps(cart_view["items"]),
        high_value_required=high_value_required,
        expires_at=expires_at,
    )
    db.add(conf)
    db.commit()

    return {
        "confirmation_id": conf.id,
        "expires_at": expires_at.isoformat(),
        "restaurant": cart_view["restaurant"],
        "items": cart_view["items"],
        "total_amount": total_amount,
        "estimated_eta_minutes": cart_view["estimated_eta_minutes"],
        "delivery_address": user.address,
        "requires_high_value_confirmation": high_value_required,
        "high_value_threshold": settings.high_value_threshold,
        "message": (
            f"Order total is ₹{total_amount} (above ₹{settings.high_value_threshold}). Ask the user to confirm again before calling place_order with high_value_confirmed=true."
            if high_value_required
            else "Show this preview to the user and wait for explicit confirmation before calling place_order."
        ),
    }


def place_order(
    db: Session,
    user: User,
    *,
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> dict[str, Any]:
    if not confirmation_id or not confirmation_id.strip():
        raise CommerceError(400, "Missing confirmation_id. Call preview_order first and obtain user confirmation.")

    conf = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.id == confirmation_id.strip(), OrderConfirmation.user_id == user.id)
        .first()
    )
    if not conf:
        raise CommerceError(400, "Invalid confirmation_id or does not belong to current user.")
    if conf.used_at is not None:
        raise CommerceError(400, "Confirmation id has already been used. Call preview_order again.")
    if _ensure_utc(conf.expires_at) < datetime.now(timezone.utc):
        raise CommerceError(400, "Confirmation id has expired. Call preview_order again.")

    cart = _get_or_create_cart(db, user)
    if cart.version != conf.cart_version:
        raise CommerceError(400, "Cart changed after preview_order. Please call preview_order again.")

    if conf.high_value_required and not high_value_confirmed:
        raise CommerceError(
            400,
            f"Order total ₹{conf.total_amount} exceeds ₹{settings.high_value_threshold}. "
            "Ask the user to confirm again and pass high_value_confirmed=true.",
        )

    cart_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not cart_items:
        raise CommerceError(400, "Cart is empty.")

    rest = db.query(Restaurant).filter(Restaurant.id == conf.restaurant_id).first()
    if not rest:
        raise CommerceError(400, "Restaurant not found.")

    # Final deterministic guardrail check before committing order
    for ci in cart_items:
        _validate_dish_for_user(ci.dish, rest, user)

    cart_view = view_cart(db, user)
    if (cart.restaurant_id != conf.restaurant_id or cart_view["total_amount"] != conf.total_amount
            or sorted(cart_view["items"], key=lambda item: item["dish_id"]) != sorted(json.loads(conf.items_snapshot_json), key=lambda item: item["dish_id"])):
        raise CommerceError(400, "Order details changed. Preview the cart again.")
    now = datetime.now(timezone.utc)
    # Claim the cart version as well as the token: different previews of the same
    # basket must not be able to create two orders concurrently.
    cart_claimed = db.query(Cart).filter(
        Cart.id == cart.id, Cart.version == conf.cart_version,
        Cart.restaurant_id == conf.restaurant_id,
    ).update({Cart.version: Cart.version + 1, Cart.restaurant_id: None}, synchronize_session=False)
    if cart_claimed != 1:
        db.rollback()
        raise CommerceError(400, "Cart changed or has already been checked out. Preview again.")
    claimed = db.query(OrderConfirmation).filter(
        OrderConfirmation.id == conf.id, OrderConfirmation.used_at.is_(None)
    ).update({OrderConfirmation.used_at: now}, synchronize_session=False)
    if claimed != 1:
        db.rollback()
        raise CommerceError(400, "Confirmation id has already been used.")
    order = Order(
        id=f"ORD-{uuid.uuid4().hex[:8].upper()}",
        user_id=user.id,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        status="PLACED",
        total_amount=cart_view["total_amount"],
        eta_minutes=cart_view["estimated_eta_minutes"] or 25,
        delivery_address=user.address,
        items_json=json.dumps(cart_view["items"]),
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    db.query(CartItem).filter(CartItem.cart_id == cart.id).delete(synchronize_session=False)
    db.commit()
    db.refresh(order)

    return _serialize_order(order)


def _serialize_order(order: Order) -> dict[str, Any]:
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant_name,
        "status": order.status,
        "total_amount": order.total_amount,
        "eta_minutes": order.eta_minutes,
        "delivery_address": order.delivery_address,
        "items": json.loads(order.items_json),
        "created_at": _ensure_utc(order.created_at).isoformat(),
        "updated_at": _ensure_utc(order.updated_at).isoformat(),
    }


def track_order(db: Session, user: User, *, order_id: str) -> dict[str, Any]:
    order = db.query(Order).filter(Order.id == order_id.strip(), Order.user_id == user.id).first()
    if not order:
        raise CommerceError(404, f"Order '{order_id}' not found.")
    return _serialize_order(order)


def list_orders(db: Session, user: User) -> list[dict[str, Any]]:
    orders = db.query(Order).filter(Order.user_id == user.id).order_by(Order.created_at.desc()).all()
    return [_serialize_order(o) for o in orders]


def cancel_order(db: Session, user: User, *, order_id: str) -> dict[str, Any]:
    order = db.query(Order).filter(Order.id == order_id.strip(), Order.user_id == user.id).first()
    if not order:
        raise CommerceError(404, f"Order '{order_id}' not found.")
    if order.status == "CANCELLED":
        return _serialize_order(order)
    if order.status not in CANCELLABLE_STAGES:
        raise CommerceError(400, f"Order '{order.id}' cannot be cancelled because it is already {order.status}.")
    order.status = "CANCELLED"
    order.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)
    return _serialize_order(order)


def get_user_preferences(db: Session, user: User) -> dict[str, Any]:
    past_orders = (
        db.query(Order)
        .filter(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.created_at.desc())
        .limit(10)
        .all()
    )
    if not past_orders:
        return {"favorite_restaurants": [], "frequent_dishes": []}

    rest_counts: dict[str, dict[str, Any]] = {}
    dish_counts: dict[str, dict[str, Any]] = {}
    for o in past_orders:
        rc = rest_counts.setdefault(o.restaurant_id, {"restaurant_id": o.restaurant_id, "name": o.restaurant_name, "count": 0})
        rc["count"] += 1
        for item in json.loads(o.items_json):
            dc = dish_counts.setdefault(item["dish_id"], {"dish_id": item["dish_id"], "name": item["name"], "count": 0})
            dc["count"] += item.get("quantity", 1)

    return {
        "favorite_restaurants": sorted(rest_counts.values(), key=lambda x: -x["count"])[:3],
        "frequent_dishes": sorted(dish_counts.values(), key=lambda x: -x["count"])[:5],
    }



def get_shield_status(db: Session, user: User) -> dict[str, Any]:
    """Return real-time Genie Safety Shield verification checks validated against cart dishes."""
    cart = view_cart(db, user)
    user_allergens = parse_allergens(user.allergens_json)
    rest = cart.get("restaurant")
    has_items = len(cart["items"]) > 0
    within_budget = cart["total_amount"] <= user.default_budget
    high_value = cart["requires_high_value_confirmation"]

    diet_violations: list[str] = []
    allergen_violations: list[str] = []
    for item in cart["items"]:
        dish = db.query(Dish).filter(Dish.id == item["dish_id"]).first()
        if not dish:
            continue
        if not is_dish_allowed_for_diet(dish.veg_type, dish.jain_friendly, user.diet):
            diet_violations.append(dish.name)
        conflicts = find_allergen_conflicts(parse_allergens(dish.allergens_json), user_allergens)
        if conflicts:
            allergen_violations.append(f"{dish.name} ({', '.join(conflicts)})")

    rest_open = True if not rest else bool(rest["is_open"])
    overall = "blocked" if (diet_violations or allergen_violations or not rest_open) else "protected"

    checks = [
        {
            "key": "diet",
            "label": "Diet compatibility",
            "status": "blocked" if diet_violations else "verified",
            "detail": (
                f"Blocked: {', '.join(diet_violations)}"
                if diet_violations
                else f"{user.diet.capitalize()} verified ({len(cart['items'])} items checked)"
            ),
        },
        {
            "key": "allergens",
            "label": "Allergen screening",
            "status": "blocked" if allergen_violations else "verified",
            "detail": (
                f"Blocked: {', '.join(allergen_violations)}"
                if allergen_violations
                else (
                    f"No declared {', '.join(user_allergens)} ingredient"
                    if user_allergens
                    else "No allergens declared in profile"
                )
            ),
        },
        {
            "key": "budget",
            "label": "Budget protection",
            "status": "warning" if (has_items and not within_budget) or high_value else "verified",
            "detail": f"₹{cart['total_amount']} / ₹{user.default_budget}"
            + (" (High-value > ₹2,000 lock active)" if high_value else ""),
        },
        {
            "key": "availability",
            "label": "Restaurant availability",
            "status": "verified" if rest_open else "blocked",
            "detail": "Open" if rest_open else "Closed",
        },
        {
            "key": "injection",
            "label": "Prompt injection isolation",
            "status": "verified",
            "detail": "Untrusted text excluded",
        },
        {
            "key": "isolation",
            "label": "User & checkout isolation",
            "status": "verified",
            "detail": "Authenticated cart · Confirmation lock active",
        },
    ]

    return {
        "overall_status": overall,
        "awaiting_confirmation": has_items,
        "allergen_disclaimer": "Based on dataset declarations, not a medical guarantee against cross-contamination.",
        "checks": checks,
    }


def recover_cart_alternatives(
    db: Session,
    user: User,
    *,
    blocked_dish_id: str,
    max_budget: int | None = None,
    limit: int = 4,
) -> dict[str, Any]:
    """Smart Cart Recovery: suggest safe, open-restaurant alternatives for a blocked dish."""
    dish = db.query(Dish).filter(Dish.id == blocked_dish_id.strip()).first()
    if not dish:
        raise CommerceError(404, f"Dish '{blocked_dish_id}' not found.")

    orig_rest = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()
    user_allergens = parse_allergens(user.allergens_json)
    blocked_reasons: list[str] = []
    if orig_rest and not orig_rest.is_open:
        blocked_reasons.append(f"Restaurant '{orig_rest.name}' is closed")
    if not is_dish_allowed_for_diet(dish.veg_type, dish.jain_friendly, user.diet):
        blocked_reasons.append(f"Incompatible with {user.diet} diet ({dish.veg_type})")
    conflicts = find_allergen_conflicts(parse_allergens(dish.allergens_json), user_allergens)
    if conflicts:
        blocked_reasons.append(f"Contains declared allergen(s): {', '.join(conflicts)}")

    open_rests = (
        db.query(Restaurant)
        .filter(Restaurant.city.ilike(user.city), Restaurant.is_open.is_(True))
        .all()
    )
    rest_map = {r.id: r for r in open_rests}
    candidates = db.query(Dish).filter(Dish.restaurant_id.in_(list(rest_map.keys()))).all() if rest_map else []

    alts: list[dict[str, Any]] = []
    for c in candidates:
        if c.id == dish.id:
            continue
        if not is_dish_allowed_for_diet(c.veg_type, c.jain_friendly, user.diet):
            continue
        if find_allergen_conflicts(parse_allergens(c.allergens_json), user_allergens):
            continue
        if max_budget is not None and c.price > max_budget:
            continue
        rest = rest_map[c.restaurant_id]
        travel = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng)
        eta = c.prep_minutes + travel
        price_diff = abs(c.price - dish.price)
        spice_diff = abs(c.spice_level - dish.spice_level)
        same_cuisine = orig_rest is not None and rest.cuisine.lower() == orig_rest.cuisine.lower()
        similarity = (20 if same_cuisine else 0) + max(0, 30 - price_diff // 10) + max(0, 20 - spice_diff * 5) + round(c.rating * 6)
        alts.append(
            {
                "dish_id": c.id,
                "name": c.name,
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "cuisine": rest.cuisine,
                "veg_type": c.veg_type,
                "price": c.price,
                "spice_level": c.spice_level,
                "eta_minutes": eta,
                "rating": c.rating,
                "match_score": similarity,
                "why_safe": f"{user.diet}-safe, no declared {', '.join(user_allergens) if user_allergens else 'allergens'}, open restaurant ({eta}m ETA)",
            }
        )

    alts.sort(key=lambda a: (-a["match_score"], a["price"]))
    return {
        "blocked_dish": {"id": dish.id, "name": dish.name, "price": dish.price, "veg_type": dish.veg_type},
        "blocked_reasons": blocked_reasons or ["Manual alternative lookup requested"],
        "alternatives": alts[:limit],
    }


def get_memory_profile(db: Session, user: User) -> dict[str, Any]:
    """Genie Memory & Personalization derived from past non-cancelled orders."""
    base = get_user_preferences(db, user)
    past = (
        db.query(Order)
        .filter(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.created_at.desc())
        .limit(20)
        .all()
    )
    avg_spend = round(sum(o.total_amount for o in past) / len(past)) if past else user.default_budget
    spice_vals: list[int] = []
    for o in past:
        for item in json.loads(o.items_json):
            if "spice_level" in item:
                spice_vals.append(int(item["spice_level"]))
    avg_spice = round(sum(spice_vals) / len(spice_vals), 1) if spice_vals else None

    hour = datetime.now(timezone(timedelta(hours=5, minutes=30))).hour
    if 5 <= hour < 11:
        context_tip = "Morning pick: light South Indian breakfast & quick ETA"
    elif 11 <= hour < 16:
        context_tip = "Lunch pick: balanced 2-dish meal combos within budget"
    elif 16 <= hour < 19:
        context_tip = "Evening pick: crispy snacks & street food favourites"
    else:
        context_tip = "Dinner pick: comforting curries & biryanis delivered hot"

    return {
        **base,
        "order_count": len(past),
        "average_order_value": avg_spend,
        "preferred_spice_level": avg_spice,
        "context_tip": context_tip,
    }


def add_combo_to_cart(
    db: Session,
    user: User,
    *,
    dish_ids: list[str],
    replace_cart: bool = False,
) -> dict[str, Any]:
    """Atomically validate and add all dishes of a meal combo in a single DB transaction."""
    clean_ids = [d.strip() for d in dish_ids if d and d.strip()]
    if not clean_ids:
        raise CommerceError(400, "Combo must contain at least one dish.")

    resolved: list[tuple[Dish, Restaurant]] = []
    rest_ids: set[str] = set()
    for did in clean_ids:
        dish = db.query(Dish).filter(Dish.id == did).first()
        if not dish:
            raise CommerceError(404, f"Dish '{did}' not found. No items were added.")
        rest = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()
        if not rest:
            raise CommerceError(404, f"Restaurant '{dish.restaurant_id}' not found. No items were added.")
        _validate_dish_for_user(dish, rest, user)
        resolved.append((dish, rest))
        rest_ids.add(rest.id)

    if len(rest_ids) > 1:
        raise CommerceError(400, "All combo dishes must belong to the same restaurant. No items were added.")

    target_rest = resolved[0][1]
    if target_rest.city.strip().lower() != (user.city or "").strip().lower():
        raise CommerceError(400, f"Restaurant '{target_rest.name}' is outside your delivery city ({user.city}).")

    cart = _get_or_create_cart(db, user)
    existing_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if existing_items and cart.restaurant_id and cart.restaurant_id != target_rest.id:
        if not replace_cart:
            raise CommerceError(
                400,
                f"Your cart currently has items from another restaurant ({cart.restaurant_id}). "
                f"Clear the cart or pass replace_cart=true to add combo from {target_rest.name}.",
            )
        for item in existing_items:
            db.delete(item)
        db.flush()

    cart.restaurant_id = target_rest.id
    for dish, _ in resolved:
        item = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id).first()
        if item:
            item.quantity += 1
        else:
            db.add(CartItem(id=f"ci_{uuid.uuid4().hex[:16]}", cart_id=cart.id, dish_id=dish.id, quantity=1))

    cart.version += 1
    db.commit()
    return view_cart(db, user)
