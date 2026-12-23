import json
from pathlib import Path
from sqlalchemy.orm import Session

from backend.auth import create_user_with_cart
from backend.models import Dish, Restaurant, User

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "twiggy_genie_v1"


def seed_database(db: Session) -> None:
    if db.query(Restaurant).count() == 0:
        restaurants_path = DATA_DIR / "restaurants.json"
        if restaurants_path.exists():
            restaurants_data = json.loads(restaurants_path.read_text(encoding="utf-8"))
            for r in restaurants_data:
                db.add(
                    Restaurant(
                        id=r["id"],
                        name=r["name"],
                        city=r["city"],
                        cuisine=r["cuisine"],
                        description=r.get("description", ""),
                        lat=float(r["lat"]),
                        lng=float(r["lng"]),
                        rating=float(r["rating"]),
                        open_hours=r.get("open_hours", "10:00-23:00"),
                        is_open=bool(r.get("is_open", True)),
                        price_band=int(r.get("price_band", 2)),
                    )
                )
            db.flush()

    if db.query(Dish).count() == 0:
        dishes_path = DATA_DIR / "dishes.json"
        if dishes_path.exists():
            dishes_data = json.loads(dishes_path.read_text(encoding="utf-8"))
            for d in dishes_data:
                db.add(
                    Dish(
                        id=d["id"],
                        restaurant_id=d["restaurant_id"],
                        name=d["name"],
                        veg_type=d["veg_type"],
                        jain_friendly=bool(d.get("jain_friendly", False)),
                        spice_level=int(d.get("spice_level", 2)),
                        allergens_json=json.dumps(d.get("allergens", [])),
                        price=int(d["price"]),
                        prep_minutes=int(d.get("prep_minutes", 15)),
                        rating=float(d.get("rating", 4.0)),
                    )
                )
            db.flush()

    db.commit()

    # Seed a demo user for quick login / incognito evaluation
    if not db.query(User).filter(User.email == "demo@twiggy.in").first():
        create_user_with_cart(
            db,
            email="demo@twiggy.in",
            password="twiggy123",
            name="Aarav (Demo)",
            city="Bengaluru",
            address="100 Feet Road, Indiranagar, Bengaluru",
            diet="veg",
            allergens=["peanut"],
            default_budget=500,
            is_eval=False,
        )
