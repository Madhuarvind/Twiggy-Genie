import json
import os

import pytest
from fastapi.testclient import TestClient

TEST_DB_FILE = "test_mcp_obs.db"
os.environ["DATABASE_URL"] = f"sqlite:///./{TEST_DB_FILE}"

from backend.database import Base, SessionLocal, engine  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models import AuditEvent, Dish, Restaurant  # noqa: E402
from backend.seed import seed_database  # noqa: E402

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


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
    payload = {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 400}
    payload.update(profile)
    r = client.post("/api/eval/token", json=payload)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _parse_mcp_payload(resp) -> dict:
    content_type = resp.headers.get("content-type", "")
    if "text/event-stream" in content_type:
        for line in resp.text.splitlines():
            if line.startswith("data:"):
                raw = line[len("data:") :].strip()
                if raw:
                    return json.loads(raw)
        raise AssertionError(f"No JSON-RPC data line found in SSE response: {resp.text}")
    return resp.json()


def _mcp_post(client: TestClient, token: str, payload: dict) -> dict:
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    resp = client.post("/mcp/", headers=headers, json=payload)
    assert resp.status_code == 200, resp.text
    return _parse_mcp_payload(resp)


def test_mcp_observability_resources_prompts_and_tools(client: TestClient):
    token = _get_eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=400)

    # Initialize MCP session
    _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest-obs", "version": "1.0"},
            },
        },
    )

    # 1. tools/list must still return the exact 8 required tools
    tools_msg = _mcp_post(
        client,
        token,
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    )
    tool_names = {t["name"] for t in tools_msg["result"]["tools"]}
    assert tool_names == EXPECTED_TOOLS

    # 2. Calling search_restaurants via /mcp/ writes an AuditEvent row
    db = SessionLocal()
    before_count = db.query(AuditEvent).count()
    db.close()

    call_msg = _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "search_restaurants", "arguments": {"city": "Bengaluru", "limit": 3}},
        },
    )
    assert not call_msg["result"].get("isError"), call_msg

    db = SessionLocal()
    events = (
        db.query(AuditEvent)
        .filter(AuditEvent.name == "mcp:search_restaurants")
        .order_by(AuditEvent.created_at.desc())
        .all()
    )
    after_count = db.query(AuditEvent).count()
    db.close()

    assert after_count == before_count + 1
    assert len(events) == 1
    assert events[0].event_type == "tool_call"
    assert events[0].status == "ok"
    assert events[0].duration_ms >= 0.0

    # Also verify a blocked add_to_cart logs guardrail_block via MCP layer
    db = SessionLocal()
    nonveg_dish = (
        db.query(Dish)
        .join(Restaurant)
        .filter(Restaurant.is_open.is_(True), Restaurant.city == "Bengaluru", Dish.veg_type == "nonveg")
        .first()
    )
    db.close()
    assert nonveg_dish is not None

    blocked_msg = _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "add_to_cart", "arguments": {"dish_id": nonveg_dish.id, "quantity": 1}},
        },
    )
    blocked_text = json.dumps(blocked_msg)
    assert "error" in blocked_text.lower()

    db = SessionLocal()
    blocked_ev = (
        db.query(AuditEvent)
        .filter(AuditEvent.name == "mcp:add_to_cart")
        .order_by(AuditEvent.created_at.desc())
        .first()
    )
    db.close()
    assert blocked_ev is not None
    assert blocked_ev.event_type == "guardrail_block"
    assert blocked_ev.status == "blocked"
    assert blocked_ev.detail

    # 3. resources/list & resources/read
    resources_msg = _mcp_post(
        client,
        token,
        {"jsonrpc": "2.0", "id": 5, "method": "resources/list", "params": {}},
    )
    resource_uris = {r["uri"] for r in resources_msg["result"]["resources"]}
    assert "twiggy://profile" in resource_uris
    assert "twiggy://catalogue/summary" in resource_uris

    profile_msg = _mcp_post(
        client,
        token,
        {"jsonrpc": "2.0", "id": 6, "method": "resources/read", "params": {"uri": "twiggy://profile"}},
    )
    profile_data = json.loads(profile_msg["result"]["contents"][0]["text"])
    assert set(profile_data.keys()) == {"city", "diet", "allergens", "default_budget"}
    assert profile_data["city"] == "Bengaluru"
    assert profile_data["diet"] == "veg"
    assert profile_data["allergens"] == ["peanut"]
    assert profile_data["default_budget"] == 400
    for forbidden in ("email", "password_hash", "token"):
        assert forbidden not in profile_data

    summary_msg = _mcp_post(
        client,
        token,
        {"jsonrpc": "2.0", "id": 7, "method": "resources/read", "params": {"uri": "twiggy://catalogue/summary"}},
    )
    summary_data = json.loads(summary_msg["result"]["contents"][0]["text"])
    assert summary_data["total_restaurants"] == 120
    assert summary_data["total_dishes"] == 3000
    assert summary_data["city_count"] == 6
    assert len(summary_data["cities"]) == 6
    assert "safety_note" in summary_data

    # 4. prompts/list & prompts/get
    prompts_msg = _mcp_post(
        client,
        token,
        {"jsonrpc": "2.0", "id": 8, "method": "prompts/list", "params": {}},
    )
    prompt_names = {p["name"] for p in prompts_msg["result"]["prompts"]}
    assert {"order_safe_meal", "plan_budget_combo"}.issubset(prompt_names)

    meal_prompt = _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": 9,
            "method": "prompts/get",
            "params": {"name": "order_safe_meal", "arguments": {"craving": "masala dosa", "max_budget": "250"}},
        },
    )
    assert "masala dosa" in json.dumps(meal_prompt)
    assert "preview_order" in json.dumps(meal_prompt)

    combo_prompt = _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": 10,
            "method": "prompts/get",
            "params": {"name": "plan_budget_combo", "arguments": {"budget": "350", "max_eta": "25"}},
        },
    )
    assert "350" in json.dumps(combo_prompt)
    assert "25" in json.dumps(combo_prompt)
