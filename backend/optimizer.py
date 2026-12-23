from typing import Any
from sqlalchemy.orm import Session

from backend.guardrails import (
    compute_travel_minutes,
    find_allergen_conflicts,
    is_dish_allowed_for_diet,
    parse_allergens,
)
from backend.models import Dish, Restaurant, User


def rank_meals(
    db: Session,
    user: User,
    *,
    mode: str = "balanced",
    budget: int | None = None,
    max_eta: int | None = None,
    cuisine: str | None = None,
    limit: int = 12,
) -> dict[str, Any]:
    """Deterministic multi-objective meal optimizer over the 3,000-dish catalogue.

    Applies hard safety filters (open restaurant, diet, declared allergens) before
    computing normalized preference scores for 'balanced', 'fastest', or 'best_value'.
    """
    target_budget = budget if budget is not None else user.default_budget
    user_allergens = parse_allergens(user.allergens_json)
    mode_norm = mode.strip().lower()
    if mode_norm not in ("balanced", "fastest", "best_value"):
        mode_norm = "balanced"

    restaurants = (
        db.query(Restaurant)
        .filter(Restaurant.city.ilike(user.city), Restaurant.is_open.is_(True))
        .all()
    )
    rest_map = {r.id: r for r in restaurants}
    if cuisine:
        c_low = cuisine.strip().lower()
        rest_map = {rid: r for rid, r in rest_map.items() if c_low in r.cuisine.lower()}

    if not rest_map:
        return {
            "mode": mode_norm,
            "budget": target_budget,
            "city": user.city,
            "evaluated_count": 0,
            "filtered_unsafe_count": 0,
            "filtered_budget_count": 0,
            "recommendations": [],
        }

    dishes = db.query(Dish).filter(Dish.restaurant_id.in_(list(rest_map.keys()))).all()

    filtered_unsafe = 0
    filtered_budget = 0
    candidates: list[dict[str, Any]] = []

    for d in dishes:
        if not is_dish_allowed_for_diet(d.veg_type, d.jain_friendly, user.diet):
            filtered_unsafe += 1
            continue
        if find_allergen_conflicts(parse_allergens(d.allergens_json), user_allergens):
            filtered_unsafe += 1
            continue
        if d.price > target_budget:
            filtered_budget += 1
            continue

        rest = rest_map[d.restaurant_id]
        travel = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng)
        eta = d.prep_minutes + travel
        if max_eta is not None and eta > max_eta:
            continue

        # Normalized component scores [0..1]
        rating_score = min(1.0, max(0.0, (d.rating - 3.0) / 2.0))
        rest_score = min(1.0, max(0.0, (rest.rating - 3.0) / 2.0))
        speed_score = min(1.0, max(0.0, 1.0 - (eta - 12) / 48.0))
        value_score = min(1.0, max(0.0, 1.0 - (d.price / max(1, target_budget)) * 0.7))

        if mode_norm == "fastest":
            weights = {"speed": 0.55, "rating": 0.25, "restaurant": 0.10, "value": 0.10}
        elif mode_norm == "best_value":
            weights = {"value": 0.50, "rating": 0.30, "restaurant": 0.10, "speed": 0.10}
        else:  # balanced
            weights = {"rating": 0.35, "speed": 0.25, "value": 0.25, "restaurant": 0.15}

        total_score = (
            weights["rating"] * rating_score
            + weights["speed"] * speed_score
            + weights["value"] * value_score
            + weights["restaurant"] * rest_score
        )
        ranking_score = max(0, min(100, round(total_score * 100)))
        candidates.append(
            {
                "dish_id": d.id,
                "name": d.name,
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "cuisine": rest.cuisine,
                "price": d.price,
                "eta_minutes": eta,
                "rating": d.rating,
                "restaurant_rating": rest.rating,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "score_pct": ranking_score,
                "score_label": f"{ranking_score}/100",
                "evidence": {
                    "weights": weights,
                    "rating_factor": round(rating_score, 2),
                    "speed_factor": round(speed_score, 2),
                    "value_factor": round(value_score, 2),
                    "reason": (
                        f"Ranked #{0} ({mode_norm.replace('_', ' ')}): "
                        f"₹{d.price}/{target_budget} budget, {eta} min ETA, ★{d.rating}"
                    ),
                },
            }
        )

    candidates.sort(key=lambda x: (-x["score_pct"], x["eta_minutes"], x["price"]))
    top = candidates[:limit]
    for idx, item in enumerate(top, start=1):
        item["evidence"]["reason"] = item["evidence"]["reason"].replace("#0", f"#{idx}")

    return {
        "mode": mode_norm,
        "budget": target_budget,
        "city": user.city,
        "evaluated_count": len(dishes),
        "filtered_unsafe_count": filtered_unsafe,
        "filtered_budget_count": filtered_budget,
        "recommendations": top,
    }



def plan_meal_combos(
    db: Session,
    user: User,
    *,
    budget: int | None = None,
    max_eta: int = 45,
    cuisine: str | None = None,
    limit: int = 6,
) -> dict[str, Any]:
    """Intelligent Budget Planner: finds complete 2-dish meal combinations from the same restaurant.

    Applies hard safety filters (open restaurant, diet, declared allergens, max_eta)
    before pairing compatible dishes whose combined total stays within budget.
    """
    target_budget = budget if budget is not None else user.default_budget
    user_allergens = parse_allergens(user.allergens_json)

    restaurants = (
        db.query(Restaurant)
        .filter(Restaurant.city.ilike(user.city), Restaurant.is_open.is_(True))
        .all()
    )
    if cuisine:
        c_low = cuisine.strip().lower()
        restaurants = [r for r in restaurants if c_low in r.cuisine.lower()]

    combos: list[dict[str, Any]] = []
    restaurants_checked = 0

    for rest in restaurants:
        restaurants_checked += 1
        travel = compute_travel_minutes(user.lat, user.lng, rest.lat, rest.lng)
        raw_dishes = db.query(Dish).filter(Dish.restaurant_id == rest.id).all()
        safe: list[tuple[Dish, int]] = []
        for d in raw_dishes:
            if not is_dish_allowed_for_diet(d.veg_type, d.jain_friendly, user.diet):
                continue
            if find_allergen_conflicts(parse_allergens(d.allergens_json), user_allergens):
                continue
            eta = d.prep_minutes + travel
            if eta > max_eta:
                continue
            if d.price <= target_budget:
                safe.append((d, eta))

        if len(safe) < 2:
            continue

        # Sort by rating desc, take top 10 per restaurant to keep combo search deterministic & fast
        safe.sort(key=lambda x: (-x[0].rating, x[0].price))
        top_safe = safe[:10]

        best_for_rest: dict[str, Any] | None = None
        for i in range(len(top_safe)):
            d1, eta1 = top_safe[i]
            for j in range(i + 1, len(top_safe)):
                d2, eta2 = top_safe[j]
                total = d1.price + d2.price
                if total > target_budget:
                    continue
                combo_eta = max(eta1, eta2)
                avg_rating = round((d1.rating + d2.rating) / 2.0, 2)
                budget_util = total / max(1, target_budget)
                speed_factor = max(0.0, min(1.0, 1.0 - (combo_eta - 12) / 48.0))
                rating_factor = max(0.0, min(1.0, (avg_rating - 3.0) / 2.0))
                score = round((0.45 * rating_factor + 0.30 * speed_factor + 0.25 * budget_util) * 100)
                savings = target_budget - total
                candidate = {
                    "combo_id": f"{d1.id}_{d2.id}",
                    "restaurant_id": rest.id,
                    "restaurant_name": rest.name,
                    "cuisine": rest.cuisine,
                    "total_price": total,
                    "budget_remaining": savings,
                    "eta_minutes": combo_eta,
                    "avg_rating": avg_rating,
                    "score_100": score,
                    "items": [
                        {
                            "dish_id": d1.id,
                            "name": d1.name,
                            "price": d1.price,
                            "veg_type": d1.veg_type,
                            "rating": d1.rating,
                        },
                        {
                            "dish_id": d2.id,
                            "name": d2.name,
                            "price": d2.price,
                            "veg_type": d2.veg_type,
                            "rating": d2.rating,
                        },
                    ],
                    "why_chosen": (
                        f"Complete 2-dish meal from {rest.name} for ₹{total} "
                        f"(₹{savings} under ₹{target_budget} budget), ready in {combo_eta} min, "
                        f"{user.diet}-safe with no declared {', '.join(user_allergens) if user_allergens else 'allergens'}."
                    ),
                }
                if best_for_rest is None or candidate["score_100"] > best_for_rest["score_100"]:
                    best_for_rest = candidate

        if best_for_rest:
            combos.append(best_for_rest)

    combos.sort(key=lambda c: (-c["score_100"], c["eta_minutes"], c["total_price"]))
    return {
        "budget": target_budget,
        "max_eta": max_eta,
        "city": user.city,
        "diet": user.diet,
        "excluded_allergens": user_allergens,
        "restaurants_checked": restaurants_checked,
        "combos": combos[:limit],
    }
