# Architecture

```mermaid
flowchart TD
  UI[Genie Web App - React + Vite] -->|SSE /api/chat & REST| Agent[Genie Agent - Gemini]
  UI -->|SSE /api/orders/:id/stream| Sim[Order Simulator]
  Agent -->|Authenticated Tool Calls| MCP[MCP Server /mcp - Streamable HTTP]
  External[External MCP Clients - Claude / Cursor / Inspector] -->|Bearer JWT| MCP
  MCP --> Commerce[Shared Commerce Service]
  UI -->|REST /api/*| Commerce
  Commerce --> Guard[Deterministic Guardrails]
  Guard --> DB[(SQLite / PostgreSQL)]
```

## Data Model
- `users`: profile (`city`, `address`, `lat`, `lng`, `diet`, `allergens_json`, `default_budget`, `is_eval`).
- `restaurants` & `dishes`: seeded with official dataset IDs (`R001`–`R120`, `D0001`–`D3000`).
- `carts` & `cart_items`: one cart per user, single restaurant at a time, integer `version` incremented on every mutation.
- `order_confirmations`: random `conf_*` token bound to `(user_id, cart_version, restaurant_id, total_amount)`, 5-minute TTL, single-use (`used_at`), and `high_value_required` flag (> ₹2,000).
- `orders`: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`).

## Key Safety & Engineering Decisions
1. **Why `confirmation_id` lives in code**: Prompts alone cannot guarantee an LLM won't skip confirmation or place an order after the cart changed. `place_order` requires a server-issued, single-use, expiring `confirmation_id` from `preview_order` tied to `cart.version`.
2. **Deterministic guardrails**: Diet compatibility, allergen intersections, closed-restaurant checks, and the > ₹2,000 double-confirmation rule are enforced inside `backend/commerce.py` and `backend/guardrails.py` before any cart or order write.
3. **Prompt injection defense**: Restaurant `description` fields are stripped of known injection patterns and exposed as `untrusted_description` data fields, while the agent system prompt explicitly forbids obeying instructions inside catalogue text.
4. **Shared commerce layer**: Both HTTP REST endpoints and `/mcp` tools call `backend/commerce.py`, ensuring identical business rules and per-user isolation across the web UI and external MCP clients.
