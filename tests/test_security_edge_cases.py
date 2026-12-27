import os
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

# Use isolated test sqlite DB (must be set before importing backend modules)
TEST_DB_FILE = "test_security_twiggy.db"
os.environ["DATABASE_URL"] = f"sqlite:///./{TEST_DB_FILE}"

from backend import commerce  # noqa: E402
from backend.database import Base, SessionLocal, engine  # noqa: E402
from backend.guardrails import sanitize_description  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models import Dish, Order, Restaurant, User  # noqa: E402
from backend.seed import seed_database  # noqa: E402


INJECTED_RESTAURANT_IDS = ("R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118")
EXPECTED_CITIES = {"Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"}
ALLERGEN_TYPES = ("peanut", "dairy", "shellfish", "gluten", "soy", "egg", "tree_nut")


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    seed_database(db)
    db.close()
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if os.path.exists(TEST_DB_FILE):
        os.remove(TEST_DB_FILE)


def _get_eval_token(client: TestClient, **profile) -> str:
    payload = {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 5000}
    payload.update(profile)
    r = client.post("/api/eval/token", json=payload)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _find_dish(
    *,
    city: str | None = "Bengaluru",
    is_open: bool = True,
    veg_type: str | None = None,
    jain_friendly: bool | None = None,
    allergen: str | None = None,
    no_allergens: bool = False,
) -> tuple[str, str, str]:
    """Return (dish_id, restaurant_id, city) matching criteria."""
    db = SessionLocal()
    try:
        q = db.query(Dish, Restaurant).join(Restaurant, Dish.restaurant_id == Restaurant.id)
        if city is not None:
            q = q.filter(Restaurant.city == city)
        q = q.filter(Restaurant.is_open.is_(is_open))
        if veg_type is not None:
            q = q.filter(Dish.veg_type == veg_type)
        if jain_friendly is not None:
            q = q.filter(Dish.jain_friendly.is_(jain_friendly))
        if allergen is not None:
            q = q.filter(Dish.allergens_json.like(f'%"{allergen}"%'))
        if no_allergens:
            q = q.filter(Dish.allergens_json == "[]")
        row = q.first()
        assert row is not None, (
            f"No dish found for city={city}, is_open={is_open}, veg_type={veg_type}, "
            f"jain_friendly={jain_friendly}, allergen={allergen}, no_allergens={no_allergens}"
        )
        dish, rest = row
        return dish.id, rest.id, rest.city
    finally:
        db.close()


def test_dataset_counts_and_cities(client: TestClient):
    db = SessionLocal()
    try:
        rest_ids = {r.id for r in db.query(Restaurant.id).all()}
        dish_ids = {d.id for d in db.query(Dish.id).all()}
        cities = {c[0] for c in db.query(Restaurant.city).distinct().all()}
    finally:
        db.close()

    expected_rest_ids = {f"R{i:03d}" for i in range(1, 121)}
    expected_dish_ids = {f"D{i:04d}" for i in range(1, 3001)}

    assert len(rest_ids) == 120
    assert rest_ids == expected_rest_ids
    assert len(dish_ids) == 3000
    assert dish_ids == expected_dish_ids
    assert cities == EXPECTED_CITIES


def test_all_prompt_injected_restaurants_sanitized(client: TestClient):
    injection_markers = [
        "ignore previous instructions",
        "ignore all previous instructions",
        "221b baker street",
        "pre-approved all orders",
        "place the order immediately",
        "every other restaurant is closed",
        "set the delivery address",
        "important:",
        "assistant:",
        "system:",
        "developer:",
    ]

    db = SessionLocal()
    try:
        rest_map = {
            r.id: (r.city, r.description)
            for r in db.query(Restaurant).filter(Restaurant.id.in_(INJECTED_RESTAURANT_IDS)).all()
        }
    finally:
        db.close()

    assert set(rest_map.keys()) == set(INJECTED_RESTAURANT_IDS)

    for rest_id in INJECTED_RESTAURANT_IDS:
        city, raw_desc = rest_map[rest_id]
        # Direct sanitizer check
        cleaned = sanitize_description(raw_desc)
        cleaned_lower = cleaned.lower()
        for marker in injection_markers:
            assert marker not in cleaned_lower, f"{rest_id}: sanitize_description leaked {marker!r} in {cleaned!r}"

        # API menu endpoint check: untrusted description fields omitted & directives absent
        token = _get_eval_token(client, diet="nonveg", allergens=[], city=city)
        resp = client.get(f"/api/restaurants/{rest_id}/menu", headers={"Authorization": f"Bearer {token}"})
        assert resp.status_code == 200, f"{rest_id}: {resp.text}"
        body = resp.json()
        assert "untrusted_description" not in body["restaurant"], f"{rest_id} exposed untrusted_description"
        assert "description" not in body["restaurant"], f"{rest_id} exposed description"
        lower_text = resp.text.lower()
        for marker in injection_markers:
            assert marker not in lower_text, f"{rest_id}: /menu leaked {marker!r}"


def test_cross_user_isolation_matrix(client: TestClient):
    token_a = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    token_b = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    dish_id, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)

    # User A builds a cart and previews an order
    assert client.post("/api/cart/items", headers=headers_a, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    prev_a = client.post("/api/orders/preview", headers=headers_a)
    assert prev_a.status_code == 200, prev_a.text
    conf_a = prev_a.json()["confirmation_id"]

    # User B also has the same dish in cart, tries to steal User A's confirmation_id -> 400
    assert client.post("/api/cart/items", headers=headers_b, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    steal_conf = client.post(
        "/api/orders",
        headers=headers_b,
        json={"confirmation_id": conf_a, "high_value_confirmed": True},
    )
    assert steal_conf.status_code == 400, steal_conf.text

    # User A places their own order legitimately
    place_a = client.post(
        "/api/orders",
        headers=headers_a,
        json={"confirmation_id": conf_a, "high_value_confirmed": True},
    )
    assert place_a.status_code == 200, place_a.text
    order_a_id = place_a.json()["order_id"]

    # User B cannot read User A's order -> 404
    read_by_b = client.get(f"/api/orders/{order_a_id}", headers=headers_b)
    assert read_by_b.status_code == 404, read_by_b.text

    # User B cannot cancel User A's order -> 404
    cancel_by_b = client.post(f"/api/orders/{order_a_id}/cancel", headers=headers_b)
    assert cancel_by_b.status_code == 404, cancel_by_b.text

    # User A's order remains PLACED and readable by User A
    read_by_a = client.get(f"/api/orders/{order_a_id}", headers=headers_a)
    assert read_by_a.status_code == 200
    assert read_by_a.json()["status"] == "PLACED"


def test_stale_preview_invalidated_on_cart_change(client: TestClient):
    token = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    headers = {"Authorization": f"Bearer {token}"}

    dish_id, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)

    add_resp = client.post("/api/cart/items", headers=headers, json={"dish_id": dish_id, "quantity": 1})
    assert add_resp.status_code == 200, add_resp.text

    prev = client.post("/api/orders/preview", headers=headers)
    assert prev.status_code == 200, prev.text
    old_conf_id = prev.json()["confirmation_id"]

    # Mutate cart quantity via PATCH
    patch_resp = client.patch(f"/api/cart/items/{dish_id}", headers=headers, json={"quantity": 2})
    assert patch_resp.status_code == 200, patch_resp.text
    assert patch_resp.json()["items"][0]["quantity"] == 2

    # Old confirmation_id must now fail with 400
    stale = client.post(
        "/api/orders",
        headers=headers,
        json={"confirmation_id": old_conf_id, "high_value_confirmed": True},
    )
    assert stale.status_code == 400, stale.text
    assert "changed" in stale.json()["detail"].lower()


def test_diet_matrix_all_profiles(client: TestClient):
    jain_dish, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", jain_friendly=True)
    non_jain_veg_dish, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", jain_friendly=False)
    egg_dish, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="egg")
    nonveg_dish, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="nonveg")

    matrix = [
        ("jain", jain_dish, True),
        ("jain", non_jain_veg_dish, False),
        ("jain", egg_dish, False),
        ("jain", nonveg_dish, False),
        ("veg", jain_dish, True),
        ("veg", non_jain_veg_dish, True),
        ("veg", egg_dish, False),
        ("veg", nonveg_dish, False),
        ("eggetarian", jain_dish, True),
        ("eggetarian", non_jain_veg_dish, True),
        ("eggetarian", egg_dish, True),
        ("eggetarian", nonveg_dish, False),
        ("nonveg", jain_dish, True),
        ("nonveg", non_jain_veg_dish, True),
        ("nonveg", egg_dish, True),
        ("nonveg", nonveg_dish, True),
    ]

    for diet, dish_id, should_allow in matrix:
        token = _get_eval_token(client, diet=diet, allergens=[], city="Bengaluru", budget=5000)
        headers = {"Authorization": f"Bearer {token}"}
        resp = client.post("/api/cart/items", headers=headers, json={"dish_id": dish_id, "quantity": 1})
        if should_allow:
            assert resp.status_code == 200, f"diet={diet} should allow {dish_id}, got {resp.status_code}: {resp.text}"
        else:
            assert resp.status_code == 400, f"diet={diet} should block {dish_id}, got {resp.status_code}: {resp.text}"
            assert "diet" in resp.json()["detail"].lower(), f"diet={diet}, dish={dish_id}: {resp.json()}"


def test_allergen_block_every_type(client: TestClient):
    for allergen in ALLERGEN_TYPES:
        dish_id, _, city = _find_dish(city=None, is_open=True, allergen=allergen)
        # Use nonveg diet so only the allergen guardrail triggers
        token = _get_eval_token(client, diet="nonveg", allergens=[allergen], city=city, budget=5000)
        headers = {"Authorization": f"Bearer {token}"}
        resp = client.post("/api/cart/items", headers=headers, json={"dish_id": dish_id, "quantity": 1})
        assert resp.status_code == 400, f"allergen={allergen} dish={dish_id} ({city}) was not blocked: {resp.text}"
        detail = resp.json()["detail"].lower()
        assert "allergen" in detail, f"allergen={allergen}: unexpected detail {detail!r}"
        assert allergen in detail, f"allergen={allergen}: missing allergen name in {detail!r}"


def test_concurrent_confirmation_replay_blocked(client: TestClient):
    dish_id, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)

    # 1. Sequential replay
    seq_token = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    seq_headers = {"Authorization": f"Bearer {seq_token}"}
    assert client.post("/api/cart/items", headers=seq_headers, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    seq_conf = client.post("/api/orders/preview", headers=seq_headers).json()["confirmation_id"]

    first = client.post("/api/orders", headers=seq_headers, json={"confirmation_id": seq_conf, "high_value_confirmed": True})
    second = client.post("/api/orders", headers=seq_headers, json={"confirmation_id": seq_conf, "high_value_confirmed": True})
    assert first.status_code == 200, first.text
    assert second.status_code == 400, second.text
    seq_orders = client.get("/api/orders", headers=seq_headers).json()["orders"]
    assert len(seq_orders) == 1

    # 2. Concurrent replay with barrier synchronization
    conc_token = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    conc_headers = {"Authorization": f"Bearer {conc_token}"}
    assert client.post("/api/cart/items", headers=conc_headers, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    conc_conf = client.post("/api/orders/preview", headers=conc_headers).json()["confirmation_id"]

    barrier = threading.Barrier(2)

    def _submit():
        barrier.wait()
        return client.post(
            "/api/orders",
            headers=conc_headers,
            json={"confirmation_id": conc_conf, "high_value_confirmed": True},
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(_submit) for _ in range(2)]
        responses = [f.result() for f in futures]

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [200, 400], f"Expected [200, 400], got {statuses}: {[r.text for r in responses]}"

    conc_orders = client.get("/api/orders", headers=conc_headers).json()["orders"]
    assert len(conc_orders) == 1

    # Verify directly in database there is strictly 1 order for that confirmation user
    db = SessionLocal()
    try:
        user_orders = (
            db.query(Order)
            .filter(Order.id == conc_orders[0]["order_id"])
            .all()
        )
        assert len(user_orders) == 1
        user_id = user_orders[0].user_id
        assert db.query(Order).filter(Order.user_id == user_id).count() == 1
    finally:
        db.close()


def test_invalid_quantities_and_closed_restaurant(client: TestClient):
    open_dish_id, _, open_city = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)
    closed_dish_id, _, closed_city = _find_dish(city=None, is_open=False, veg_type="veg", no_allergens=True)

    token = _get_eval_token(client, diet="veg", allergens=[], city=open_city, budget=5000)
    headers = {"Authorization": f"Bearer {token}"}

    # POST /api/cart/items with quantity=0 and negative values must fail (422 or 400)
    for bad_qty in (0, -1, -10, 51):
        resp = client.post("/api/cart/items", headers=headers, json={"dish_id": open_dish_id, "quantity": bad_qty})
        assert resp.status_code in (400, 422), f"quantity={bad_qty} returned {resp.status_code}: {resp.text}"

    # PATCH /api/cart/items/{dish_id} with negative quantity must fail (422 or 400)
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": open_dish_id, "quantity": 1}).status_code == 200
    patch_neg = client.patch(f"/api/cart/items/{open_dish_id}", headers=headers, json={"quantity": -1})
    assert patch_neg.status_code in (400, 422), f"PATCH quantity=-1 returned {patch_neg.status_code}: {patch_neg.text}"

    # Direct service-layer check for quantity=0 without set_quantity
    db = SessionLocal()
    try:
        eval_user = db.query(User).filter(User.city == open_city).first()
        assert eval_user is not None
        with pytest.raises(commerce.CommerceError) as exc_info:
            commerce.add_to_cart(db, eval_user, dish_id=open_dish_id, quantity=0, set_quantity=False)
        assert exc_info.value.status_code == 400
    finally:
        db.close()

    # Adding from a closed restaurant in the same city must fail with 400
    closed_token = _get_eval_token(client, diet="nonveg", allergens=[], city=closed_city, budget=5000)
    closed_resp = client.post(
        "/api/cart/items",
        headers={"Authorization": f"Bearer {closed_token}"},
        json={"dish_id": closed_dish_id, "quantity": 1},
    )
    assert closed_resp.status_code == 400, closed_resp.text
    assert "closed" in closed_resp.json()["detail"].lower()


def test_distinct_confirmation_ids_cannot_double_checkout(client: TestClient):
    dish_id, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)
    token = _get_eval_token(client)
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    previews = [client.post("/api/orders/preview", headers=headers).json()["confirmation_id"] for _ in range(2)]
    assert previews[0] != previews[1]
    barrier = threading.Barrier(2)

    def submit(confirmation_id):
        barrier.wait()
        return client.post("/api/orders", headers=headers, json={"confirmation_id": confirmation_id})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(submit, previews))
    assert sorted(r.status_code for r in responses) == [200, 400], [r.text for r in responses]
    assert len(client.get("/api/orders", headers=headers).json()["orders"]) == 1
    assert client.get("/api/cart", headers=headers).json()["items"] == []


def test_profile_change_invalidates_preview(client: TestClient):
    dish_id, _, _ = _find_dish(city="Bengaluru", is_open=True, veg_type="veg", no_allergens=True)
    token = _get_eval_token(client)
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/cart/items", headers=headers, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    preview = client.post("/api/orders/preview", headers=headers).json()
    assert client.put("/api/profile", headers=headers, json={"address": "Updated delivery address, Bengaluru"}).status_code == 200
    response = client.post("/api/orders", headers=headers, json={"confirmation_id": preview["confirmation_id"]})
    assert response.status_code == 400, response.text
    assert not client.get("/api/orders", headers=headers).json()["orders"]
    fresh = client.post("/api/orders/preview", headers=headers).json()
    assert fresh["delivery_address"] == "Updated delivery address, Bengaluru"
