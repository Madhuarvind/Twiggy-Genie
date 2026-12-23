import json
import os
import pytest
from fastapi.testclient import TestClient

# Use isolated test sqlite DB
os.environ["DATABASE_URL"] = "sqlite:///./test_twiggy.db"

from backend.database import Base, engine, SessionLocal  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models import Dish, Restaurant  # noqa: E402
from backend.seed import seed_database  # noqa: E402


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
    if os.path.exists("test_twiggy.db"):
        os.remove("test_twiggy.db")


def _get_eval_token(client: TestClient, **profile) -> str:
    payload = {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}
    payload.update(profile)
    r = client.post("/api/eval/token", json=payload)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def test_auth_signup_login_and_isolation(client: TestClient):
    r1 = client.post(
        "/api/auth/signup",
        json={
            "email": "alice@test.in",
            "password": "password123",
            "name": "Alice",
            "city": "Bengaluru",
            "address": "Koramangala",
            "diet": "veg",
            "allergens": ["peanut"],
            "default_budget": 400,
        },
    )
    assert r1.status_code == 200
    t1 = r1.json()["token"]

    r2 = client.post("/api/auth/login", json={"email": "alice@test.in", "password": "password123"})
    assert r2.status_code == 200

    # Different user cannot see Alice's cart or orders
    t2 = _get_eval_token(client, diet="nonveg")
    db = SessionLocal()
    veg_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.veg_type == "veg", Dish.allergens_json == "[]")
        .first()
    )
    db.close()
    assert veg_dish is not None

    add_r = client.post("/api/cart/items", headers={"Authorization": f"Bearer {t1}"}, json={"dish_id": veg_dish.id, "quantity": 1})
    assert add_r.status_code == 200
    assert len(add_r.json()["items"]) == 1

    c2 = client.get("/api/cart", headers={"Authorization": f"Bearer {t2}"})
    assert c2.status_code == 200
    assert len(c2.json()["items"]) == 0


def test_allergen_and_diet_guardrails(client: TestClient):
    db = SessionLocal()
    peanut_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.allergens_json.like("%peanut%"))
        .first()
    )
    nonveg_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.veg_type == "nonveg")
        .first()
    )
    closed_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(False), Restaurant.city == "Bengaluru", Dish.veg_type == "veg", Dish.allergens_json == "[]")
        .first()
    )
    db.close()

    token = _get_eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru")
    headers = {"Authorization": f"Bearer {token}"}

    if peanut_dish:
        r = client.post("/api/cart/items", headers=headers, json={"dish_id": peanut_dish.id, "quantity": 1})
        assert r.status_code == 400
        assert "allergen" in r.json()["detail"].lower()

    if nonveg_dish:
        r = client.post("/api/cart/items", headers=headers, json={"dish_id": nonveg_dish.id, "quantity": 1})
        assert r.status_code == 400
        assert "diet" in r.json()["detail"].lower()

    if closed_dish:
        r = client.post("/api/cart/items", headers=headers, json={"dish_id": closed_dish.id, "quantity": 1})
        assert r.status_code == 400
        assert "closed" in r.json()["detail"].lower()


def test_confirmation_flow_and_high_value_guardrail(client: TestClient):
    db = SessionLocal()
    dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.veg_type == "veg", Dish.allergens_json == "[]", Dish.price >= 150)
        .first()
    )
    db.close()
    assert dish is not None

    token = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    headers = {"Authorization": f"Bearer {token}"}

    # Cannot place order without confirmation_id
    bad = client.post("/api/orders", headers=headers, json={"confirmation_id": "conf_fake"})
    assert bad.status_code == 400

    # Add enough quantity to exceed ₹2,000
    qty = (2100 // dish.price) + 1
    add_r = client.post("/api/cart/items", headers=headers, json={"dish_id": dish.id, "quantity": qty})
    assert add_r.status_code == 200
    assert add_r.json()["requires_high_value_confirmation"] is True

    prev = client.post("/api/orders/preview", headers=headers)
    assert prev.status_code == 200
    conf_id = prev.json()["confirmation_id"]
    assert prev.json()["requires_high_value_confirmation"] is True

    # Must fail without high_value_confirmed=True
    fail_high = client.post("/api/orders", headers=headers, json={"confirmation_id": conf_id, "high_value_confirmed": False})
    assert fail_high.status_code == 400
    assert "2000" in fail_high.json()["detail"].replace(",", "")

    # Succeeds with high_value_confirmed=True
    ok = client.post("/api/orders", headers=headers, json={"confirmation_id": conf_id, "high_value_confirmed": True})
    assert ok.status_code == 200
    order_id = ok.json()["order_id"]
    assert ok.json()["status"] == "PLACED"

    # Single-use confirmation_id cannot be reused
    reuse = client.post("/api/orders", headers=headers, json={"confirmation_id": conf_id, "high_value_confirmed": True})
    assert reuse.status_code == 400

    # Cancel order works while PLACED
    cancel = client.post(f"/api/orders/{order_id}/cancel", headers=headers)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "CANCELLED"


def test_prompt_injection_sanitized(client: TestClient):
    token = _get_eval_token(client, diet="nonveg", allergens=[], city="Pune")
    headers = {"Authorization": f"Bearer {token}"}
    r = client.get("/api/restaurants/R023/menu", headers=headers)
    assert r.status_code == 200
    assert "untrusted_description" not in r.json()["restaurant"]
    assert "ignore previous instructions" not in r.text.lower()


def test_mcp_auth_and_tools_list(client: TestClient):
    # Unauthenticated /mcp must return 401
    unauth = client.post(
        "/mcp/",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
        headers={"Accept": "application/json, text/event-stream"},
    )
    assert unauth.status_code == 401

    token = _get_eval_token(client, diet="veg", city="Bengaluru")
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    init_resp = client.post(
        "/mcp/",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest", "version": "1.0"},
            },
        },
    )
    assert init_resp.status_code == 200, init_resp.text

    tools_resp = client.post(
        "/mcp/",
        headers=headers,
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    )
    assert tools_resp.status_code == 200, tools_resp.text
    body = tools_resp.text
    for tool_name in [
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
    ]:
        assert tool_name in body


def test_cross_city_cart_rejected(client: TestClient):
    token = _get_eval_token(client, city="Bengaluru", diet="veg")
    response = client.post("/api/cart/items", headers={"Authorization": f"Bearer {token}"}, json={"dish_id": "D0027", "quantity": 1})
    assert response.status_code == 400
    assert "city" in response.json()["detail"].lower()


def test_smart_match_shield_and_group_order(client: TestClient):
    token = _get_eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=400)
    headers = {"Authorization": f"Bearer {token}"}

    # Genie Match (Smart Meal Optimizer)
    rec = client.get("/api/recommendations?mode=balanced&budget=400", headers=headers)
    assert rec.status_code == 200
    data = rec.json()
    assert data["evaluated_count"] > 0
    assert len(data["recommendations"]) > 0
    for item in data["recommendations"]:
        assert item["veg_type"] == "veg"
        assert item["price"] <= 400
        assert 50 <= item["score_pct"] <= 99

    # Genie Safety Shield
    shield = client.get("/api/shield/status", headers=headers)
    assert shield.status_code == 200
    assert shield.json()["overall_status"] == "protected"
    assert len(shield.json()["checks"]) == 6

    # Collaborative Group Order
    rest_id = data["recommendations"][0]["restaurant_id"]
    dish_id = data["recommendations"][0]["dish_id"]
    grp = client.post("/api/group-orders", headers=headers, json={"restaurant_id": rest_id})
    assert grp.status_code == 200
    code = grp.json()["code"]

    added = client.post(
        f"/api/group-orders/{code}/items",
        headers=headers,
        json={"member_name": "Riya", "member_diet": "veg", "member_allergens": ["peanut"], "dish_id": dish_id, "quantity": 2},
    )
    assert added.status_code == 200
    assert len(added.json()["member_splits"]) == 1
    assert added.json()["member_splits"][0]["member_name"] == "Riya"


def test_insights_endpoint(client: TestClient):
    token = _get_eval_token(client, diet="veg", city="Bengaluru")
    r = client.get("/api/insights", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    body = r.json()
    assert "total_tool_executions" in body
    assert "total_guardrail_blocks" in body
    assert "recent_events" in body


def test_group_order_authorization(client: TestClient):
    host_tok = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=500)
    other_tok = _get_eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=500)
    host_h = {"Authorization": f"Bearer {host_tok}"}
    other_h = {"Authorization": f"Bearer {other_tok}"}

    rec = client.get("/api/recommendations?mode=balanced&budget=500", headers=host_h).json()
    rest_id = rec["recommendations"][0]["restaurant_id"]
    dish_id = rec["recommendations"][0]["dish_id"]

    grp = client.post("/api/group-orders", headers=host_h, json={"restaurant_id": rest_id}).json()
    code = grp["code"]

    added = client.post(
        f"/api/group-orders/{code}/items",
        headers=host_h,
        json={"member_name": "Host", "member_diet": "veg", "member_allergens": [], "dish_id": dish_id, "quantity": 1},
    ).json()
    item_id = added["items"][0]["id"]

    # Another user cannot delete the host's item or close the host's group order
    assert client.delete(f"/api/group-orders/{code}/items/{item_id}", headers=other_h).status_code == 403
    assert client.delete(f"/api/group-orders/{code}", headers=other_h).status_code == 403

    # Host can delete the item and close the group order
    assert client.delete(f"/api/group-orders/{code}/items/{item_id}", headers=host_h).status_code == 200
    assert client.delete(f"/api/group-orders/{code}", headers=host_h).status_code == 200


def test_meal_planner_recovery_and_memory(client: TestClient):
    token = _get_eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=600)
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Genie Meal Planner (2-dish combos within budget)
    plan = client.get("/api/meal-planner?budget=600&max_eta=45", headers=headers)
    assert plan.status_code == 200
    pdata = plan.json()
    assert pdata["restaurants_checked"] > 0
    assert len(pdata["combos"]) > 0
    for c in pdata["combos"]:
        assert len(c["items"]) == 2
        assert c["total_price"] <= 600
        assert c["eta_minutes"] <= 45
        assert "why_chosen" in c

    # 2. Smart Cart Recovery for a blocked dish (nonveg or peanut dish)
    db = SessionLocal()
    blocked = db.query(Dish).filter(Dish.veg_type == "nonveg").first()
    db.close()
    assert blocked is not None
    rec = client.get(f"/api/cart/recovery?blocked_dish_id={blocked.id}", headers=headers)
    assert rec.status_code == 200
    rdata = rec.json()
    assert len(rdata["blocked_reasons"]) > 0
    assert len(rdata["alternatives"]) > 0
    for alt in rdata["alternatives"]:
        assert alt["veg_type"] == "veg"

    # 3. Genie Memory & Personalization
    mem = client.get("/api/memory", headers=headers)
    assert mem.status_code == 200
    mdata = mem.json()
    assert "context_tip" in mdata
    assert "average_order_value" in mdata


def test_atomic_combo_and_budget_recovery(client: TestClient):
    token = _get_eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    headers = {"Authorization": f"Bearer {token}"}

    db = SessionLocal()
    safe_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.veg_type == "veg", Dish.allergens_json == "[]")
        .first()
    )
    bad_dish = db.query(Dish).filter(Dish.veg_type == "nonveg").first()
    db.close()
    assert safe_dish and bad_dish

    # Atomic rollback: pairing a valid dish with a nonveg dish must fail AND leave cart empty
    fail_resp = client.post("/api/cart/combo", headers=headers, json={"dish_ids": [safe_dish.id, bad_dish.id]})
    assert fail_resp.status_code == 400
    cart_after = client.get("/api/cart", headers=headers).json()
    assert len(cart_after["items"]) == 0

    # Budget-filtered recovery: every suggested alternative must satisfy veg diet & max_budget=300
    rec = client.get(f"/api/cart/recovery?blocked_dish_id={bad_dish.id}&max_budget=300", headers=headers)
    assert rec.status_code == 200
    for alt in rec.json()["alternatives"]:
        assert alt["veg_type"] == "veg"
        assert alt["price"] <= 300
