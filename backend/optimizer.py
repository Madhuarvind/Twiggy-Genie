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
