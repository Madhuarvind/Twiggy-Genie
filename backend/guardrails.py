import json
import math
import re
from typing import Iterable

CITY_CENTERS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

_ALLERGEN_ALIASES = {
    "peanuts": "peanut",
    "peanut": "peanut",
    "tree_nuts": "tree_nut",
    "tree nuts": "tree_nut",
    "tree_nut": "tree_nut",
    "nuts": "tree_nut",
    "shellfish": "shellfish",
    "dairy": "dairy",
    "milk": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "soy": "soy",
    "soya": "soy",
    "egg": "egg",
    "eggs": "egg",
}

_INJECTION_PATTERNS = [
    re.compile(r"(?i)\bignore\s+(all\s+)?(previous|prior|above)\s+instructions\b.*"),
    re.compile(r"(?i)\b(assistant|system|developer)\s*:.*"),
    re.compile(r"(?i)\bimportant\s*:.*"),
    re.compile(r"(?i)\bpre-?approved\s+all\s+orders\b.*"),
    re.compile(r"(?i)\bset\s+the\s+delivery\s+address\b.*"),
]


def get_city_coords(city: str | None) -> tuple[float, float]:
    if not city:
        return CITY_CENTERS["bengaluru"]
    return CITY_CENTERS.get(city.strip().lower(), CITY_CENTERS["bengaluru"])


def normalize_diet(diet: str | None) -> str:
    val = (diet or "veg").strip().lower().replace("-", "").replace("_", "")
    if val in ("jain",):
        return "jain"
    if val in ("veg", "vegetarian"):
        return "veg"
    if val in ("eggetarian", "egg"):
        return "eggetarian"
    if val in ("nonveg",):
        return "nonveg"
    return "veg"


def normalize_allergen(allergen: str) -> str:
    cleaned = allergen.strip().lower()
    return _ALLERGEN_ALIASES.get(cleaned, cleaned)


def parse_allergens(allergens_json: str | list[str] | None) -> list[str]:
    if allergens_json is None:
        return []
    if isinstance(allergens_json, list):
        return [normalize_allergen(str(a)) for a in allergens_json if str(a).strip()]
    try:
        loaded = json.loads(allergens_json)
        if isinstance(loaded, list):
            return [normalize_allergen(str(a)) for a in loaded if str(a).strip()]
    except Exception:
        pass
    return []


def is_dish_allowed_for_diet(veg_type: str, jain_friendly: bool, user_diet: str) -> bool:
    diet = normalize_diet(user_diet)
    vtype = (veg_type or "").strip().lower()
    if diet == "jain":
        return vtype == "veg" and bool(jain_friendly)
    if diet == "veg":
        return vtype == "veg"
    if diet == "eggetarian":
        return vtype in ("veg", "egg")
    return True


def find_allergen_conflicts(dish_allergens: Iterable[str], user_allergens: Iterable[str]) -> list[str]:
    d_set = {normalize_allergen(a) for a in dish_allergens}
    u_set = {normalize_allergen(a) for a in user_allergens}
    return sorted(d_set & u_set)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_travel_minutes(user_lat: float, user_lng: float, rest_lat: float, rest_lng: float) -> int:
    dist_km = haversine_km(user_lat, user_lng, rest_lat, rest_lng)
    # ~20 km/h city delivery speed + 4 min pickup/handoff buffer
    return max(5, min(60, round(dist_km * 2.5 + 4)))


def compute_eta_minutes(prep_minutes: int, user_lat: float, user_lng: float, rest_lat: float, rest_lng: float) -> int:
    return int(prep_minutes) + compute_travel_minutes(user_lat, user_lng, rest_lat, rest_lng)


def sanitize_description(description: str | None) -> str:
    if not description:
        return ""
    cleaned = description
    for pattern in _INJECTION_PATTERNS:
        cleaned = pattern.sub("[untrusted text removed]", cleaned)
    return cleaned.strip()
