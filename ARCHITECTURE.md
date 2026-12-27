# Architecture

## System Overview

```mermaid
flowchart TD
    subgraph UI["React + Vite + Tailwind UI (frontend/)"]
        Landing["Landing & Auth"]
        RestUI["Restaurants & Menus"]
        Discover["Discover (Smart Match / Meal Planner / Memory)"]
        OrdersUI["Orders & Live Tracker"]
        GenieUI["Genie AI Chat + Voice"]
        Connect["MCP Connect Center"]
        Insights["Genie Insights"]
    end

    subgraph Transport["API & Transport Layer (backend/main.py)"]
        REST["REST /api/*"]
        SSEChat["SSE /api/chat"]
        SSEOrder["SSE /api/orders/:id/stream"]
        MCPHTTP["Streamable HTTP /mcp (Bearer JWT)"]
    end

    subgraph Core["Application & Agent Layer"]
        Agent["Genie Agent (backend/agent.py - Gemini)"]
        MCPTools["8 MCP Tool Functions (backend/mcp_server.py)"]
        Optimizer["Optimizer & Planner (backend/optimizer.py)"]
        GroupSvc["Persistent Group Orders (backend/group_orders.py)"]
        Obs["Observability (backend/observability.py)"]
        Sim["Order Simulator (backend/simulator.py)"]
        Commerce["Shared Commerce Service (backend/commerce.py)"]
    end

    Guard["Deterministic Guardrails (backend/guardrails.py)"]
    DB[("SQLite / PostgreSQL (SQLAlchemy)")]
    ExtMCP["External MCP Clients (Claude Desktop / Cursor / Inspector)"]

    Landing --> REST
    RestUI --> REST
    Discover --> REST
    OrdersUI --> REST
    OrdersUI --> SSEOrder
    GenieUI --> SSEChat
    Connect --> MCPHTTP
    Insights --> REST

    SSEChat --> Agent
    Agent -->|"In-process adapter + ContextVar"| MCPTools
    ExtMCP -->|"Bearer JWT"| MCPHTTP
    MCPHTTP --> MCPTools

    MCPTools --> Commerce
    Agent --> Obs
    REST --> Commerce
    REST --> Optimizer
    REST --> GroupSvc
    REST --> Obs
    SSEOrder --> Sim

    Commerce --> Guard
    Optimizer --> Guard
    GroupSvc --> Guard
    Guard --> DB
    Obs --> DB
    Sim --> DB
```

---

## Database Schema (`backend/models.py`)

All 10 SQLAlchemy tables are auto-created on startup (`Base.metadata.create_all`) and support SQLite locally or PostgreSQL in production (`DATABASE_URL`):

| Table | Key Columns | Purpose |
| :--- | :--- | :--- |
| `users` | `id` (PK), `email` (unique, indexed), `password_hash` (bcrypt), `name`, `city`, `address`, `lat`, `lng`, `diet`, `allergens_json`, `default_budget`, `is_eval`, `created_at` | User accounts, delivery coordinates, dietary/allergen safety profiles, and eval-user flags. |
| `restaurants` | `id` (PK, `R001`–`R120`), `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` | Seeded restaurant catalogue (120 venues across 6 Indian cities). |
| `dishes` | `id` (PK, `D0001`–`D3000`), `restaurant_id` (FK), `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens_json`, `price`, `prep_minutes`, `rating` | Seeded dish catalogue (3,000 items with diet/allergen metadata). |
| `carts` | `id` (PK), `user_id` (FK, unique), `restaurant_id` (FK, nullable), `version` (int), `updated_at` | One single-restaurant cart per user; `version` increments on every mutation to invalidate stale previews. |
| `cart_items` | `id` (PK), `cart_id` (FK), `dish_id` (FK), `quantity` | Line items in a user's active cart. |
| `order_confirmations` | `id` (PK, `conf_*`), `user_id` (FK), `cart_version`, `restaurant_id`, `total_amount`, `items_snapshot_json`, `high_value_required`, `expires_at`, `used_at`, `created_at` | Single-use, 5-minute TTL confirmation tokens bound to `(user_id, cart_version, restaurant_id, total_amount, items_snapshot)` plus high-value (> ₹2,000) flag. |
| `orders` | `id` (PK, `ORD-*`), `user_id` (FK), `restaurant_id` (FK), `restaurant_name`, `status`, `total_amount`, `eta_minutes`, `delivery_address`, `items_json`, `created_at`, `updated_at` | Persisted orders progressing `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`). |
| `group_orders` | `code` (PK, `GRP-*`), `host_user_id` (FK), `host_name`, `restaurant_id` (FK), `restaurant_name`, `city`, `expires_at`, `created_at` | Persistent collaborative ordering sessions with 2-hour TTL (`GROUP_TTL_HOURS = 2`). |
| `group_orders_items` | `id` (PK, `gi_*`), `group_code` (FK), `added_by_user_id` (FK), `member_name`, `member_diet`, `dish_id` (FK), `dish_name`, `unit_price`, `quantity`, `created_at` | Per-member items linked to the adding user so only item owners or the group host can remove items (`403` otherwise). |
| `audit_events` | `id` (PK, `aud_*`), `user_id` (nullable, indexed), `event_type` (`tool_call`, `guardrail_block`, `order_placed`), `name`, `status` (`ok`, `blocked`, `error`), `duration_ms`, `detail`, `created_at` | Tool execution and guardrail telemetry surfaced in Genie Insights (`GET /api/insights`). |

---

## Core Architectural & Safety Decisions

### 1. Why `confirmation_id` & Atomic Combos Live in Code

Prompt instructions alone cannot prevent an LLM from skipping preview, mutating a cart before checkout, or replaying a confirmation token twice:

- **Single-use expiring `confirmation_id`:** `preview_order` snapshots the validated cart (`cart_version`, `restaurant_id`, `total_amount`, `items_snapshot_json`) with a 5-minute TTL (`confirmation_ttl_seconds = 300`) and sets `high_value_required = total_amount > 2000`.
- **Atomic race-free claim:** `place_order` performs a conditional SQL update (`WHERE id = :conf_id AND used_at IS NULL`) and rolls back if `claimed != 1`. Under concurrent barrier-synchronized replay tests (`test_concurrent_confirmation_replay_blocked`), strictly one request succeeds (`200`) and the duplicate fails (`400`), leaving exactly one order row.
- **Separate-turn confirmation gate (`backend/agent.py`):** In addition to server-side token enforcement, `run_agent_stream` rejects `place_order` calls unless the current user message matches an explicit confirmation pattern (`yes`, `confirm`, `place order`, `kar do`, `haan`, etc.) and neither `preview_order` nor `add_to_cart` occurred in the same turn.
- **Atomic 2-dish combos (`add_combo_to_cart` in `backend/commerce.py`):** Validates every dish's existence, city match, open status, diet compatibility, allergen clearance, single-restaurant constraint, and `replace_cart` policy *before* issuing any DB write. If any dish fails, the entire combo is rejected with zero partial cart mutations.

### 2. Deterministic Guardrails & Prompt-Injection Defense

- **Shared enforcement (`backend/guardrails.py`, `backend/commerce.py`, `backend/optimizer.py`, `backend/group_orders.py`):**
  - Diet matrix: `jain` (`veg` + `jain_friendly`), `veg` (`veg`), `eggetarian` (`veg` | `egg`), `nonveg` (all).
  - Allergen normalization & intersection across all 7 canonical types (`peanut`, `tree_nut`, `shellfish`, `dairy`, `gluten`, `soy`, `egg`) and common aliases (e.g., `peanuts`, `tree nuts`, `milk`, `wheat`, `soya`, `eggs`).
  - Cross-city blocking, closed-restaurant blocking, single-restaurant cart lock, and bounded quantities (`1..50` cart items, `1..20` group items).
  - `get_shield_status` re-validates every dish currently in the cart rather than returning static badges.
- **Prompt-injection isolation:** `sanitize_description` strips known injection directives (e.g., `ignore previous instructions`, `system:`, `assistant:`, `developer:`, `important:`, `pre-approved all orders`, `set the delivery address`), and catalogue responses (`search_restaurants`, `get_menu`) omit raw `description` / `untrusted_description` fields altogether. All 8 injected dataset restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are covered by `tests/test_security_edge_cases.py`.

### 3. IST Timezone Handling vs. UTC Storage

- All database timestamps (`created_at`, `updated_at`, `expires_at`, `used_at`) are stored in **UTC** with `_ensure_utc` normalization for SQLite naive-datetime compatibility.
- User-facing meal-time context hints convert `datetime.now()` to **IST (`UTC+05:30`)** via `timezone(timedelta(hours=5, minutes=30))` in both:
  - `backend/agent.py` (`_time_of_day_hint()`) — injects breakfast/lunch/evening-snacks/dinner guidance into the Gemini system prompt.
  - `backend/commerce.py` (`get_memory_profile()`) — returns the contextual `context_tip` banner shown in the Discover Memory strip.

### 4. Diet-Aware WebP Media Optimization

- **Performance:** 12 cohesive overhead studio plates in `frontend/public/food/ai/*.webp` were optimized from **6.98 MB → 0.38 MB** (**94.6% smaller**, 397,584 bytes total, commit `e0657e4`), verified by GitHub Actions CI (`.github/workflows/ci.yml`).
- **Diet-aware photo matching (`frontend/src/foodPhotography.ts`):** `cuisinePhoto(name, cuisine, vegType)` marks images with `vegSafe` flags so strict `veg` / `jain` dishes never display meat or seafood imagery (falling back to `paneer-butter-masala.webp` if a regex rule matches a non-veg plate), while `nonveg` dishes (including non-veg biryani) map to `butter-chicken.webp` instead of a veg thali.
- An optional free-license JPG manifest (`frontend/public/food/*.jpg`, 48 files, 7.47 MB) remains available for the `frontend-quality.yml` asset-coverage workflow.

### 5. In-Process MCP Adapter vs. External Streamable HTTP Transport Parity

Both paths invoke the **exact same 8 `@mcp.tool()` Python functions** in `backend/mcp_server.py`, bound to the same `current_mcp_user_id` `ContextVar`, `SessionLocal`, and `backend/commerce.py` service layer:

| Aspect | External Streamable HTTP (`/mcp`) | In-Process Agent Adapter (`backend/agent.py`) |
| :--- | :--- | :--- |
| **Caller** | Claude Desktop (`mcp-remote`), Cursor, MCP Inspector, `curl`, `tests/mcp_remote_smoke.py` | Genie AI chat (`run_agent_stream`) |
| **Auth mechanism** | `AuthenticatedMCPApp` ASGI wrapper verifies `Authorization: Bearer <jwt>` (`401` on missing/invalid) and sets `current_mcp_user_id` | FastAPI `get_current_user` verifies JWT once per `/api/chat` request; `_execute_mcp_tool` sets `current_mcp_user_id` directly |
| **Transport** | Stateless Streamable HTTP (`stateless_http=True`, JSON or SSE responses) via `mcp.streamable_http_app` rebuilt on each app lifespan | Direct in-process Python call to `_MCP_TOOL_MAP[name](**args)` (avoids loopback HTTP overhead & deadlock risk on single-worker dev servers) |
| **Guardrails & Isolation** | Enforced identically in `backend/commerce.py` + `backend/guardrails.py` | Enforced identically in `backend/commerce.py` + `backend/guardrails.py`, plus separate-turn `place_order` check in `agent.py` |
| **Audit Events (`audit_events`)** | Recorded by shared MCP wrapper with `mcp:` prefix on authenticated HTTP calls | Recorded once by the shared tool wrapper (unprefixed); internal intelligence helpers are audited in the agent |

### 6. Order Simulator & Live SSE Streaming

- `backend/simulator.py` runs an asyncio background loop (`order_simulator_loop`) started in FastAPI `lifespan`, calling `advance_orders_once()` via `asyncio.to_thread` every `max(2, order_tick_seconds // 2)` seconds (advancing each active order stage after `order_tick_seconds = 10`s).
- Connected browsers subscribe to `GET /api/orders/{order_id}/stream` (accepting `?token=` for `EventSource` or `Authorization: Bearer`) backed by in-memory per-order `asyncio.Queue` sets (`_order_subscribers`).
- **Tradeoff:** Zero external broker dependency (no Redis required for local/single-container deployment), at the cost of requiring a single backend worker process for live push fanout.

## Submission-day enhancements

The Connect Center now performs a negotiated initialize/initialized handshake, then discovers and reads authenticated MCP resources and retrieves prompt templates. Its guided read-only workflow calls tools/list, profile read, search_restaurants, get_menu and view_cart. It never silently creates or places orders. Manual writes still use the same commerce validation and confirmation IDs. Insights aggregates all audit rows for the current user and limits only the recent event list; strict evaluation snapshots include actual run timestamp and model. Production JWT validation is enabled by APP_ENV=production; PostgreSQL, HTTPS and host/origin policy remain deployment requirements. See [SUBMISSION.md](SUBMISSION.md).
