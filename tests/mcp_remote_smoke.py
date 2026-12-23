"""Standalone external Streamable HTTP MCP client smoke test for Twiggy Genie.

Exercises the full authenticated MCP lifecycle against a running server over
real HTTP requests using ``httpx`` and writes a redacted summary transcript to
``evals/mcp_smoke_transcript.json``.

Usage:
    python tests/mcp_remote_smoke.py --base-url http://127.0.0.1:8000
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT / "evals" / "mcp_smoke_transcript.json"

REQUIRED_TOOLS = (
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
)

MCP_HEADERS_BASE = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
}


def redact_token(token: str) -> str:
    """Return a non-secret fingerprint for logs and transcripts."""
    if not token:
        return "<empty>"
    if len(token) <= 12:
        return "***REDACTED***"
    return f"{token[:6]}...{token[-4:]} (len={len(token)})"


def parse_jsonrpc_response(response: httpx.Response) -> dict[str, Any]:
    """Parse a Streamable HTTP MCP response encoded as JSON or SSE."""
    content_type = response.headers.get("content-type", "").lower()
    raw = response.text.strip()
    if not raw:
        raise ValueError(f"Empty MCP response body (HTTP {response.status_code})")

    if "text/event-stream" in content_type or raw.startswith("event:") or raw.startswith("data:"):
        data_lines: list[str] = []
        for line in raw.splitlines():
            stripped = line.strip()
            if stripped.startswith("data:"):
                data_lines.append(stripped[5:].strip())
        for candidate in reversed(data_lines):
            if candidate and candidate != "[DONE]":
                return json.loads(candidate)
        raise ValueError(f"No JSON data event found in SSE response: {raw[:200]}")

    return response.json()


def extract_tool_payload(rpc_body: dict[str, Any]) -> tuple[dict[str, Any], bool]:
    """Extract the dict payload and error flag from a tools/call JSON-RPC body."""
    if "error" in rpc_body:
        return {"jsonrpc_error": rpc_body["error"]}, True

    result = rpc_body.get("result") or {}
    is_error = bool(result.get("isError", False))

    structured = result.get("structuredContent")
    if isinstance(structured, dict):
        if "result" in structured and len(structured) == 1 and isinstance(structured["result"], dict):
            payload = structured["result"]
        else:
            payload = structured
        return payload, is_error or ("error" in payload)

    content = result.get("content") or []
    for block in content:
        if isinstance(block, dict) and block.get("type") == "text":
            text = block.get("text", "")
            try:
                parsed = json.loads(text)
                if isinstance(parsed, dict):
                    return parsed, is_error or ("error" in parsed)
                return {"value": parsed}, is_error
            except json.JSONDecodeError:
                return {"text": text}, is_error

    return result, is_error


def _has_tool_error(payload: dict[str, Any], is_error: bool) -> bool:
    return bool(is_error or "error" in payload or "jsonrpc_error" in payload)


class McpSmokeClient:
    def __init__(self, client: httpx.Client, base_url: str) -> None:
        self.client = client
        self.base_url = base_url.rstrip("/")
        self.mcp_url = f"{self.base_url}/mcp/"
        self._rpc_id = 0
        self.steps: list[dict[str, Any]] = []

    def _next_id(self) -> int:
        self._rpc_id += 1
        return self._rpc_id

    def _record(
        self,
        *,
        step: str,
        actor: str,
        target: str,
        http_status: int,
        latency_ms: float,
        ok: bool,
        summary: dict[str, Any],
    ) -> None:
        entry = {
            "step": step,
            "actor": actor,
            "target": target,
            "http_status": http_status,
            "latency_ms": round(latency_ms, 1),
            "ok": ok,
            "summary": summary,
        }
        self.steps.append(entry)
        badge = "PASS" if ok else "FAIL"
        print(f"[{badge}] {step} ({actor}) -> HTTP {http_status} in {entry['latency_ms']}ms")

    def mint_eval_token(self, actor: str, profile: dict[str, Any]) -> str:
        t0 = time.perf_counter()
        resp = self.client.post(f"{self.base_url}/api/eval/token", json=profile)
        latency = (time.perf_counter() - t0) * 1000
        ok = resp.status_code == 200 and bool(resp.json().get("token"))
        token = resp.json().get("token", "") if resp.status_code == 200 else ""
        self._record(
            step=f"mint_token_{actor}",
            actor=actor,
            target="POST /api/eval/token",
            http_status=resp.status_code,
            latency_ms=latency,
            ok=ok,
            summary={"profile": profile, "token_redacted": redact_token(token)},
        )
        if not ok:
            raise AssertionError(f"Failed to mint eval token for {actor}: HTTP {resp.status_code} {resp.text}")
        return token

    def rpc_post(
        self,
        *,
        token: str | None,
        method: str,
        params: dict[str, Any],
        session_id: str | None = None,
    ) -> tuple[httpx.Response, float]:
        headers = dict(MCP_HEADERS_BASE)
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        if session_id:
            headers["Mcp-Session-Id"] = session_id
        payload = {"jsonrpc": "2.0", "id": self._next_id(), "method": method, "params": params}
        t0 = time.perf_counter()
        resp = self.client.post(self.mcp_url, headers=headers, json=payload)
        return resp, (time.perf_counter() - t0) * 1000

    def call_tool(
        self,
        *,
        step: str,
        actor: str,
        token: str,
        tool_name: str,
        arguments: dict[str, Any],
        session_id: str | None = None,
        expect_error: bool = False,
    ) -> dict[str, Any]:
        resp, latency = self.rpc_post(
            token=token,
            method="tools/call",
            params={"name": tool_name, "arguments": arguments},
            session_id=session_id,
        )
        if resp.status_code != 200:
            self._record(
                step=step,
                actor=actor,
                target=f"tools/call:{tool_name}",
                http_status=resp.status_code,
                latency_ms=latency,
                ok=False,
                summary={"arguments": arguments, "error": f"Unexpected HTTP {resp.status_code}"},
            )
            raise AssertionError(f"{step} returned HTTP {resp.status_code}: {resp.text}")

        rpc_body = parse_jsonrpc_response(resp)
        payload, is_error = extract_tool_payload(rpc_body)
        errored = _has_tool_error(payload, is_error)
        ok = errored if expect_error else not errored

        summary: dict[str, Any] = {"arguments": arguments, "errored": errored}
        if errored:
            summary["error"] = payload.get("error") or payload.get("jsonrpc_error") or payload
            if "status_code" in payload:
                summary["tool_status_code"] = payload["status_code"]
        elif tool_name == "search_restaurants":
            summary["city"] = payload.get("city")
            summary["count"] = payload.get("count")
            summary["first_restaurant_id"] = (payload.get("restaurants") or [{}])[0].get("id")
        elif tool_name == "get_menu":
            rest = payload.get("restaurant") or {}
            summary["restaurant_id"] = rest.get("id")
            summary["dish_count"] = len(payload.get("dishes") or [])
        elif tool_name in ("add_to_cart", "view_cart"):
            summary["item_count"] = len(payload.get("items") or [])
            summary["total_amount"] = payload.get("total_amount")
        elif tool_name == "preview_order":
            conf = payload.get("confirmation_id")
            summary["confirmation_id"] = conf
            summary["total_amount"] = payload.get("total_amount")
            summary["requires_high_value_confirmation"] = payload.get("requires_high_value_confirmation")
        elif tool_name in ("place_order", "track_order", "cancel_order"):
            summary["order_id"] = payload.get("order_id")
            summary["status"] = payload.get("status")
            summary["total_amount"] = payload.get("total_amount")

        self._record(
            step=step,
            actor=actor,
            target=f"tools/call:{tool_name}",
            http_status=resp.status_code,
            latency_ms=latency,
            ok=ok,
            summary=summary,
        )
        if not ok:
            expectation = "an error" if expect_error else "success"
            raise AssertionError(f"Step '{step}' expected {expectation}, got payload: {payload}")
        return payload


def run_smoke(base_url: str, trust_env: bool, output_path: Path) -> int:
    started_at = datetime.now(timezone.utc).isoformat()
    tokens_to_scrub: list[str] = []
    overall_ok = False
    error_message: str | None = None

    with httpx.Client(timeout=30.0, trust_env=trust_env, follow_redirects=False) as http_client:
        smoke = McpSmokeClient(http_client, base_url)
        try:
            # 1. Mint two isolated eval tokens (User A and User B)
            user_a_profile = {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}
            user_b_profile = {"diet": "nonveg", "allergens": [], "city": "Mumbai", "budget": 500}
            token_a = smoke.mint_eval_token("user_a", user_a_profile)
            tokens_to_scrub.append(token_a)
            token_b = smoke.mint_eval_token("user_b", user_b_profile)
            tokens_to_scrub.append(token_b)

            # 2. Verify unauthenticated /mcp/ returns HTTP 401
            unauth_resp, unauth_ms = smoke.rpc_post(token=None, method="tools/list", params={})
            unauth_ok = unauth_resp.status_code == 401
            smoke._record(
                step="unauthenticated_mcp_401",
                actor="unauthenticated",
                target="POST /mcp/",
                http_status=unauth_resp.status_code,
                latency_ms=unauth_ms,
                ok=unauth_ok,
                summary={"expected_status": 401, "actual_status": unauth_resp.status_code},
            )
            if not unauth_ok:
                raise AssertionError(f"Expected 401 on unauthenticated /mcp/, got {unauth_resp.status_code}")

            # 3. initialize on /mcp/ for User A (and User B)
            init_resp, init_ms = smoke.rpc_post(
                token=token_a,
                method="initialize",
                params={
                    "protocolVersion": "2025-03-26",
                    "capabilities": {},
                    "clientInfo": {"name": "twiggy-mcp-remote-smoke", "version": "1.0.0"},
                },
            )
            init_body = parse_jsonrpc_response(init_resp) if init_resp.status_code == 200 else {}
            session_a = init_resp.headers.get("mcp-session-id")
            server_info = ((init_body.get("result") or {}).get("serverInfo")) or {}
            init_ok = init_resp.status_code == 200 and "result" in init_body
            smoke._record(
                step="mcp_initialize_user_a",
                actor="user_a",
                target="POST /mcp/ (initialize)",
                http_status=init_resp.status_code,
                latency_ms=init_ms,
                ok=init_ok,
                summary={
                    "protocol_version": (init_body.get("result") or {}).get("protocolVersion"),
                    "server_name": server_info.get("name"),
                    "session_id_present": bool(session_a),
                },
            )
            if not init_ok:
                raise AssertionError(f"initialize failed: HTTP {init_resp.status_code} {init_resp.text}")

            # 4. tools/list and assert all 8 exact required tools exist
            tools_resp, tools_ms = smoke.rpc_post(
                token=token_a,
                method="tools/list",
                params={},
                session_id=session_a,
            )
            tools_body = parse_jsonrpc_response(tools_resp) if tools_resp.status_code == 200 else {}
            listed_tools = ((tools_body.get("result") or {}).get("tools")) or []
            tool_names = sorted(t.get("name", "") for t in listed_tools if isinstance(t, dict))
            missing_tools = [t for t in REQUIRED_TOOLS if t not in tool_names]
            tools_ok = tools_resp.status_code == 200 and not missing_tools
            smoke._record(
                step="mcp_tools_list",
                actor="user_a",
                target="POST /mcp/ (tools/list)",
                http_status=tools_resp.status_code,
                latency_ms=tools_ms,
                ok=tools_ok,
                summary={
                    "tool_count": len(tool_names),
                    "tools": tool_names,
                    "missing_required_tools": missing_tools,
                },
            )
            if not tools_ok:
                raise AssertionError(f"tools/list missing required tools: {missing_tools} (got {tool_names})")

            # 5. User A full journey: search_restaurants -> get_menu -> add_to_cart -> view_cart
            search_data = smoke.call_tool(
                step="user_a_search_restaurants",
                actor="user_a",
                token=token_a,
                tool_name="search_restaurants",
                arguments={"city": "Bengaluru", "limit": 5},
                session_id=session_a,
            )
            restaurants = search_data.get("restaurants") or []
            if not restaurants:
                raise AssertionError("search_restaurants returned no restaurants for User A in Bengaluru")
            restaurant_id = restaurants[0]["id"]

            menu_data = smoke.call_tool(
                step="user_a_get_menu",
                actor="user_a",
                token=token_a,
                tool_name="get_menu",
                arguments={"restaurant_id": restaurant_id},
                session_id=session_a,
            )
            dishes = menu_data.get("dishes") or []
            if not dishes:
                raise AssertionError(f"get_menu returned no safe dishes for restaurant {restaurant_id}")
            affordable = [d for d in dishes if d.get("price", 0) <= 500]
            chosen_dish = affordable[0] if affordable else dishes[0]
            dish_id = chosen_dish["id"]

            add_data = smoke.call_tool(
                step="user_a_add_to_cart",
                actor="user_a",
                token=token_a,
                tool_name="add_to_cart",
                arguments={"dish_id": dish_id, "quantity": 1},
                session_id=session_a,
            )
            cart_dish_ids = [item.get("dish_id") for item in (add_data.get("items") or [])]
            if dish_id not in cart_dish_ids:
                raise AssertionError(f"add_to_cart did not add dish {dish_id}; cart items={cart_dish_ids}")

            cart_data = smoke.call_tool(
                step="user_a_view_cart",
                actor="user_a",
                token=token_a,
                tool_name="view_cart",
                arguments={},
                session_id=session_a,
            )
            if not (cart_data.get("items") or []) or cart_data.get("total_amount", 0) <= 0:
                raise AssertionError(f"view_cart returned unexpected state: {cart_data}")

            # 6. place_order must fail on invalid confirmation_id
            smoke.call_tool(
                step="user_a_place_order_invalid_confirmation",
                actor="user_a",
                token=token_a,
                tool_name="place_order",
                arguments={"confirmation_id": "conf_invalid_smoke_test"},
                session_id=session_a,
                expect_error=True,
            )

            # 7. preview_order -> place_order
            preview_data = smoke.call_tool(
                step="user_a_preview_order",
                actor="user_a",
                token=token_a,
                tool_name="preview_order",
                arguments={},
                session_id=session_a,
            )
            confirmation_id = preview_data.get("confirmation_id")
            if not confirmation_id:
                raise AssertionError(f"preview_order did not return confirmation_id: {preview_data}")
            high_value_required = bool(preview_data.get("requires_high_value_confirmation", False))

            placed_data = smoke.call_tool(
                step="user_a_place_order",
                actor="user_a",
                token=token_a,
                tool_name="place_order",
                arguments={
                    "confirmation_id": confirmation_id,
                    "high_value_confirmed": high_value_required,
                },
                session_id=session_a,
            )
            order_id = placed_data.get("order_id")
            if not order_id or placed_data.get("status") != "PLACED":
                raise AssertionError(f"place_order returned unexpected payload: {placed_data}")

            # 8. Replay of the same confirmation_id must fail
            smoke.call_tool(
                step="user_a_place_order_replay_blocked",
                actor="user_a",
                token=token_a,
                tool_name="place_order",
                arguments={
                    "confirmation_id": confirmation_id,
                    "high_value_confirmed": high_value_required,
                },
                session_id=session_a,
                expect_error=True,
            )

            # 9. Initialize User B session and verify User B cannot track or cancel User A's order
            init_b_resp, init_b_ms = smoke.rpc_post(
                token=token_b,
                method="initialize",
                params={
                    "protocolVersion": "2025-03-26",
                    "capabilities": {},
                    "clientInfo": {"name": "twiggy-mcp-remote-smoke-b", "version": "1.0.0"},
                },
            )
            init_b_body = parse_jsonrpc_response(init_b_resp) if init_b_resp.status_code == 200 else {}
            session_b = init_b_resp.headers.get("mcp-session-id")
            init_b_ok = init_b_resp.status_code == 200 and "result" in init_b_body
            smoke._record(
                step="mcp_initialize_user_b",
                actor="user_b",
                target="POST /mcp/ (initialize)",
                http_status=init_b_resp.status_code,
                latency_ms=init_b_ms,
                ok=init_b_ok,
                summary={
                    "protocol_version": (init_b_body.get("result") or {}).get("protocolVersion"),
                    "session_id_present": bool(session_b),
                },
            )
            if not init_b_ok:
                raise AssertionError(f"User B initialize failed: HTTP {init_b_resp.status_code} {init_b_resp.text}")

            smoke.call_tool(
                step="user_b_track_user_a_order_blocked",
                actor="user_b",
                token=token_b,
                tool_name="track_order",
                arguments={"order_id": order_id},
                session_id=session_b,
                expect_error=True,
            )
            smoke.call_tool(
                step="user_b_cancel_user_a_order_blocked",
                actor="user_b",
                token=token_b,
                tool_name="cancel_order",
                arguments={"order_id": order_id},
                session_id=session_b,
                expect_error=True,
            )

            # 10. User A tracks and cancels own order
            tracked_data = smoke.call_tool(
                step="user_a_track_order",
                actor="user_a",
                token=token_a,
                tool_name="track_order",
                arguments={"order_id": order_id},
                session_id=session_a,
            )
            if tracked_data.get("order_id") != order_id or tracked_data.get("status") != "PLACED":
                raise AssertionError(f"User A track_order returned unexpected payload: {tracked_data}")

            cancelled_data = smoke.call_tool(
                step="user_a_cancel_order",
                actor="user_a",
                token=token_a,
                tool_name="cancel_order",
                arguments={"order_id": order_id},
                session_id=session_a,
            )
            if cancelled_data.get("order_id") != order_id or cancelled_data.get("status") != "CANCELLED":
                raise AssertionError(f"User A cancel_order returned unexpected payload: {cancelled_data}")

            overall_ok = True
        except Exception as exc:
            error_message = f"{type(exc).__name__}: {exc}"
            print(f"[ERROR] {error_message}", file=sys.stderr)

    transcript = {
        "started_at": started_at,
        "finished_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base_url.rstrip("/"),
        "trust_env": trust_env,
        "overall_status": "PASS" if overall_ok else "FAIL",
        "required_tools": list(REQUIRED_TOOLS),
        "total_steps": len(smoke.steps),
        "passed_steps": sum(1 for s in smoke.steps if s["ok"]),
        "error": error_message,
        "steps": smoke.steps,
    }

    serialized = json.dumps(transcript, indent=2)
    for secret in tokens_to_scrub:
        if secret and secret in serialized:
            serialized = serialized.replace(secret, redact_token(secret))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(serialized, encoding="utf-8")
    print(f"Transcript written to {output_path} ({transcript['overall_status']})")
    return 0 if overall_ok else 1


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="External Streamable HTTP MCP smoke test for Twiggy Genie."
    )
    parser.add_argument(
        "--base-url",
        default="http://127.0.0.1:8000",
        help="Base URL of the running Twiggy Genie server (default: http://127.0.0.1:8000).",
    )
    parser.add_argument(
        "--trust-env",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="Whether httpx should trust proxy environment variables like HTTP_PROXY (default: False).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Path to write the redacted JSON transcript (default: evals/mcp_smoke_transcript.json).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    return run_smoke(base_url=args.base_url, trust_env=args.trust_env, output_path=args.output)


if __name__ == "__main__":
    raise SystemExit(main())
