# Twiggy Genie

AI-powered food ordering over authenticated **Model Context Protocol (MCP)**, built with FastAPI, SQLAlchemy, the official Python MCP SDK (`mcp.server.mcpserver.MCPServer`, Streamable HTTP), Google Gemini, and React + TypeScript + Tailwind CSS.

Seeded with all **120 restaurants** (`R001`–`R120`) and **3,000 dishes** (`D0001`–`D3000`) across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune) from `data/twiggy_genie_v1/`.

> **Live application:** https://twiggy-genie-qwb4.onrender.com · **MCP endpoint:** https://twiggy-genie-qwb4.onrender.com/mcp/ · Public HTTPS health/frontend and all 18 MCP smoke checks passed on the initial live release ([evidence](https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52138596195)). Fresh strict initial-turn benchmark: 29/40 passed (72.5%), 14 total constraint flags; see [report](evals/strict_results.json). Free Render database expires January 26, 2027, before the January 31 availability requirement; continued availability is not yet assured.

---

## Submission and release evidence

See [SUBMISSION.md](SUBMISSION.md) for the rubric mapping, 27 December implementation log, evidence ledger, release gates and walkthrough. Latest tested revisions are listed there; the initial public deployment and fresh LLM evaluation have been verified. See the tracker for the final chat-formatting release status and hosting limitation.

## Application Surfaces

| Surface | Component(s) | Capabilities |
| :--- | :--- | :--- |
| **Public Landing Page** | `frontend/src/components/LandingPage.tsx` | Product showcase covering Genie AI, Genie Match, Genie Shield, Genie Connect, 8 MCP tools, workflow walkthrough, sign-in/sign-up entry, and 1-click demo login. |
| **Auth** | `frontend/src/components/AuthScreen.tsx` | Email/password signup (`POST /api/auth/signup`), login (`POST /api/auth/login`), bcrypt hashing, HS256 Bearer JWT sessions (72h TTL), and demo login (`demo@twiggy.in` / `twiggy123`). |
| **Profile & Guardrails** | `frontend/src/components/ProfileModal.tsx`, `frontend/src/components/SafetyShield.tsx` | City, delivery address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), 7 declared allergen exclusions, default ₹ budget, and live **Genie Safety Shield** checking 6 deterministic controls against the active cart. |
| **Discover** | `frontend/src/components/SmartMatchPanel.tsx`, `frontend/src/components/MealPlannerPanel.tsx` | **Genie Smart Match** (deterministic ranking in `balanced`, `fastest`, and `best_value` modes with score evidence), **Meal Planner** (complete 2-dish same-restaurant combos within budget & ETA, added atomically via `POST /api/cart/combo`), and **Memory** strip (`GET /api/memory` with IST time-of-day tip, average order value, favorite restaurants, and spice trend). |
| **Restaurants & Menus** | `frontend/src/components/RestaurantsPage.tsx` | Full city catalogue browser with cuisine chips, search, price/rating/ETA/open-only filters, safe dish menus, spice filters, blocked-match indicators, and add-to-cart actions. |
| **Genie AI Chat** | `frontend/src/App.tsx`, `backend/agent.py` | Multi-turn Gemini tool-calling agent with SSE streaming (`POST /api/chat`), collapsible tool-call/result traces, IST (`UTC+05:30`) meal-time context hints, past-order preference memory, explicit separate-turn confirmation gate, and **English / Hindi / Hinglish / Tamil** text & Web Speech API voice input/output (`en-IN`, `hi-IN`, `ta-IN`). |
| **Group Order** | `frontend/src/components/GroupOrderPanel.tsx`, `backend/group_orders.py` | Persistent DB-backed shared ordering rooms (`group_orders`, `group_orders_items`), `GRP-XXXXXXXX` invite codes, 2-hour expiry, per-member diet & allergen validation, split-bill totals, and owner/host authorization (`403` for non-owners removing items or non-hosts closing sessions). |
| **Orders & Cart Recovery** | `frontend/src/components/OrderTracker.tsx`, `frontend/src/components/OrdersPage.tsx`, `frontend/src/components/CartRecoveryCard.tsx` | Live SSE order tracking (`GET /api/orders/{order_id}/stream`) across `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, order cancellation (`PLACED`/`ACCEPTED`/`PREPARING`), 1-click safe reorder (`OrdersPage.tsx`), and blocked-dish safe swap recovery (`GET /api/cart/recovery`, `CartRecoveryCard.tsx`). |
| **MCP Connect Center** | `frontend/src/components/McpPlayground.tsx` | Interactive Streamable HTTP `/mcp` JSON-RPC explorer: initialize session, load live `tools/list` schemas, run any of the 8 tools with presets, inspect formatted responses & latency, toggle redacted Bearer token visibility, inspect request transcript, and copy configs for Claude Desktop, Cursor, MCP Inspector, and `curl`. |
| **Genie Insights** | `frontend/src/components/InsightsPanel.tsx`, `backend/observability.py` | Live DB audit telemetry (`audit_events`: tool execution count, guardrail block count, average latency, recent event log) alongside the distinctly labeled **historical eval snapshot**. |

> **Integration Note:** `OrdersPage.tsx` and `CartRecoveryCard.tsx` are present in `frontend/src/components/` alongside the wired workspace tabs in `App.tsx` (`Genie AI`, `Discover`, `Restaurants`, `Group Order`, `MCP Playground`, `Insights`) and the live sidebar `OrderTracker`.

---

## Required API & MCP Contract

### 1. Mint an Eval / MCP User Token (`POST /api/eval/token`)

Creates an isolated eval user (`is_eval=true`) with its own empty cart and returns a Bearer JWT scoped to that user:

```bash
curl -sS -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{
  "token": "<jwt_bearer_token>"
}
```

Use `Authorization: Bearer <jwt_bearer_token>` on all `/mcp` and authenticated `/api/*` requests.

### 2. Authenticated Streamable HTTP MCP Server (`/mcp`)

Mounted via `AuthenticatedMCPApp` in `backend/main.py` using stateless Streamable HTTP (`stateless_http=True`). Unauthenticated or invalid-token requests return `HTTP 401`.

**All 8 exposed MCP tools (`backend/mcp_server.py`):**

| Tool | Purpose & Guardrails | Key Arguments |
| :--- | :--- | :--- |
| `search_restaurants` | Search city restaurants with diet, allergen, price, rating, ETA, and open-only filtering. | `city`, `cuisine`, `query`, `veg_only`, `max_price`, `min_rating`, `max_eta`, `open_only=true`, `limit=12` |
| `get_menu` | Return safe dishes plus `blocked_matches` explaining diet/allergen exclusions (raw descriptions omitted). | `restaurant_id` (req), `query`, `max_price`, `max_spice`, `min_spice`, `veg_only` |
| `add_to_cart` | Add, update, or remove a dish; enforces city, open-restaurant, diet, allergen, and single-restaurant rules. | `dish_id` (req), `quantity=1`, `replace_cart=false`, `set_quantity=false` |
| `view_cart` | Return current cart items, subtotal, ETA, `exceeds_budget`, and `requires_high_value_confirmation`. | *(none)* |
| `preview_order` | Re-validate all cart guardrails and issue a single-use, 5-minute expiring `confirmation_id` bound to `cart.version`. | *(none)* |
| `place_order` | Atomically claim `confirmation_id`, verify cart snapshot & high-value confirmation (> ₹2,000), create order, and clear cart. | `confirmation_id` (req), `high_value_confirmed=false` |
| `track_order` | Track live status and ETA of an order owned by the authenticated user (`404` for other users' orders). | `order_id` (req) |
| `cancel_order` | Cancel an owned order while in `PLACED`, `ACCEPTED`, or `PREPARING`. | `order_id` (req) |

### 3. Client Configuration Examples

**`claude_desktop_config.json` (via `mcp-remote`, matching the MCP Connect Center):**

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://127.0.0.1:8000/mcp",
        "--header",
        "Authorization: Bearer <YOUR_JWT_TOKEN>"
      ]
    }
  }
}
```

**Cursor / Direct Streamable HTTP clients:**

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://127.0.0.1:8000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_JWT_TOKEN>"
      }
    }
  }
}
```

**`curl` Streamable HTTP check (`tools/list`):**

```bash
curl -sS -X POST "http://127.0.0.1:8000/mcp/" \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

**MCP Inspector:**

```bash
npx @modelcontextprotocol/inspector \
  --transport http \
  --server-url "http://127.0.0.1:8000/mcp" \
  --header "Authorization: Bearer <YOUR_JWT_TOKEN>"
```

### 4. Additional REST Endpoints (`backend/main.py`)

- **Health:** `GET /health`
- **Auth & Profile:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/eval/token`, `GET /api/profile`, `PUT /api/profile`
- **Catalogue & Discovery:** `GET /api/restaurants`, `GET /api/restaurants/{restaurant_id}/menu`, `GET /api/recommendations`, `GET /api/meal-planner`, `GET /api/memory`, `GET /api/cart/recovery`
- **Cart & Checkout:** `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/{dish_id}`, `DELETE /api/cart`, `POST /api/cart/combo`, `POST /api/orders/preview`, `POST /api/orders`
- **Orders & Streaming:** `GET /api/orders`, `GET /api/orders/{order_id}`, `POST /api/orders/{order_id}/cancel`, `GET /api/orders/{order_id}/stream` (SSE; accepts `?token=` or `Authorization: Bearer`)
- **Agent Chat:** `POST /api/chat` (SSE)
- **Safety & Observability:** `GET /api/shield/status`, `GET /api/insights`
- **Group Orders:** `POST /api/group-orders`, `GET /api/group-orders/{code}`, `POST /api/group-orders/{code}/items`, `DELETE /api/group-orders/{code}/items/{item_id}`, `DELETE /api/group-orders/{code}`

---

## Verified Tests & Evaluation Evidence

### 1. Automated Backend & Security Suite (`pytest -v tests`)

**Result: 19/19 passed** (2 test modules, isolated SQLite databases):

- **`tests/test_commerce_and_mcp.py` (11 tests):**
  - Auth signup/login & cart isolation (`test_auth_signup_login_and_isolation`)
  - Allergen, diet & closed-restaurant guardrails (`test_allergen_and_diet_guardrails`)
  - Confirmation flow, > ₹2,000 high-value double confirmation, single-use replay & cancel (`test_confirmation_flow_and_high_value_guardrail`)
  - Prompt-injection sanitization on `R023` (`test_prompt_injection_sanitized`)
  - Authenticated `/mcp/` 401 guard, `initialize`, and all 8 tools in `tools/list` (`test_mcp_auth_and_tools_list`)
  - Cross-city cart rejection (`test_cross_city_cart_rejected`)
  - Smart Match, Safety Shield (6 checks), and Group Order split creation (`test_smart_match_shield_and_group_order`)
  - Insights endpoint contract (`test_insights_endpoint`)
  - Group order owner/host authorization (`403` for non-owner/non-host, `200` for host) (`test_group_order_authorization`)
  - Meal Planner 2-dish combos, Cart Recovery, and Memory (`test_meal_planner_recovery_and_memory`)
  - Atomic combo rollback on mixed valid/invalid dish list + budget-capped recovery (`test_atomic_combo_and_budget_recovery`)
- **`tests/test_security_edge_cases.py` (8 tests):**
  - Dataset counts (`120` restaurants, `3,000` dishes, 6 cities) (`test_dataset_counts_and_cities`)
  - All 8 prompt-injected restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) sanitized & raw descriptions omitted from `/menu` (`test_all_prompt_injected_restaurants_sanitized`)
  - Cross-user isolation matrix across confirmation tokens, order read (`404`), and cancel (`404`) (`test_cross_user_isolation_matrix`)
  - Stale preview invalidation on cart mutation (`test_stale_preview_invalidated_on_cart_change`)
  - Full **4×4 diet compatibility matrix** (`jain`, `veg`, `eggetarian`, `nonveg` × jain/non-jain veg/egg/nonveg) (`test_diet_matrix_all_profiles`)
  - All **7 allergen types** blocked (`peanut`, `dairy`, `shellfish`, `gluten`, `soy`, `egg`, `tree_nut`) (`test_allergen_block_every_type`)
  - Sequential & **concurrent barrier-synchronized confirmation replay race** (`[200, 400]`, strictly 1 DB order created) (`test_concurrent_confirmation_replay_blocked`)
  - Invalid quantities (`0`, `-1`, `-10`, `51`) & closed-restaurant blocking (`test_invalid_quantities_and_closed_restaurant`)

### 2. External Streamable HTTP MCP Smoke Test (`tests/mcp_remote_smoke.py`)

**Result: 18/18 steps PASS** — full redacted transcript saved in `evals/mcp_smoke_transcript.json` (executed against local server `http://127.0.0.1:18765`, MCP protocol `2025-03-26`, `2026-12-23T06:22:21Z`–`2026-12-23T06:22:22Z`).

Verified steps:
1. Mint isolated User A (`veg`, `peanut`, Bengaluru) and User B (`nonveg`, Mumbai) tokens via `POST /api/eval/token`
2. Unauthenticated `POST /mcp/` returns `HTTP 401`
3. MCP `initialize` & `tools/list` return all 8 required tools (0 missing)
4. Full User A lifecycle: `search_restaurants` → `get_menu` → `add_to_cart` → `view_cart` → invalid `confirmation_id` rejected (`400`) → `preview_order` → `place_order` (`ORD-F36D9FD6`) → replay blocked (`400`)
5. Cross-user isolation: User B `track_order` & `cancel_order` on User A's order both blocked (`404`)
6. User A `track_order` (`PLACED`) → `cancel_order` (`CANCELLED`)

Re-run against any running server:

```bash
python tests/mcp_remote_smoke.py --base-url http://127.0.0.1:8000
```

### 3. Historical Agent Evaluation Snapshot (`evals/latest_results.json`)

> **Important:** The metrics below are a **historical 25-intent snapshot** generated before recent checkout hardening and UI additions. They are **not** a fresh score for the current revision. Running a fresh 40-intent evaluation requires a valid `GEMINI_API_KEY`.

| Metric | Historical 25-Intent Snapshot |
| :--- | :--- |
| Model | `gemini-3.5-flash-lite` |
| Intents evaluated | 25 |
| Task success rate | **25/25 (100.0%)** |
| Constraint violations | **0** |
| Avg tool calls / intent | **2.68** |
| Avg / p95 latency | 11,280.4 ms / 30,490 ms (includes free-tier 15 RPM backoff retries) |
| Token usage | 222,310 input + 3,818 output tokens |
| Estimated cost | ~`\$0.0356` (`0.03564` USD recorded in `evals/latest_results.json`) |

Run a fresh 40-intent evaluation (requires `GEMINI_API_KEY`):

```bash
python evals/run_evals.py --limit 40 --output evals/strict_results.json
```

---

## Local Setup

1. **Create environment & configure `.env`**
   ```bash
   cp .env.example .env
   ```
   Variables in `.env.example`:
   - `DATABASE_URL=sqlite:///./twiggy.db` (zero-config SQLite locally, or set a PostgreSQL connection URL)
   - `JWT_SECRET=` (set a strong random secret in non-local environments)
   - `GEMINI_API_KEY=` (required for live Genie AI chat and `evals/run_evals.py`; REST API, Smart Match, Meal Planner, Group Orders, and `/mcp` work without it)

2. **Install & run backend**
   ```bash
   python -m venv .venv
   # Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn backend.main:app --reload --port 8000
   ```
   On startup (`lifespan` in `backend/main.py`), the database schema is auto-created, `data/twiggy_genie_v1/` (120 restaurants, 3,000 dishes) is seeded, the demo user is created, and the async order simulator loop starts.

3. **Run frontend (dev mode)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Or build production static files (`cd frontend && npm run build`) so FastAPI serves the full SPA directly at `http://127.0.0.1:8000`.

4. **Demo Login**
   - **Email:** `demo@twiggy.in`
   - **Password:** `twiggy123`
   - **Seeded profile:** Bengaluru · `veg` · excludes `peanut` · ₹500 default budget

---

## Deployment & CI

### Docker & Render

- **`Dockerfile`**: Multi-stage build using `node:22-slim` to install dependencies, use committed food assets, and build `frontend/dist`, then `python:3.12-slim` running `uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
- **`render.yaml`**: Render web service blueprint (`runtime: docker`, `plan: free`, `healthCheckPath: /health`) declaring `DATABASE_URL`, auto-generated `JWT_SECRET`, and `GEMINI_API_KEY`.
- *(No live deployed URL is asserted in this repository; deploy from `render.yaml` or Docker with your own secrets.)*

### GitHub Actions CI

- **`.github/workflows/ci.yml`** (runs on push & PR to `main`):
  - **Backend Tests:** Python 3.12, installs `requirements.txt`, runs `pytest -v tests` plus a live Uvicorn MCP smoke test. See the current CI run for the actual count.
  - **Frontend Build & Assets:** Node 22, runs `npm --prefix frontend ci`, `npm --prefix frontend run build`, and verifies all 12 curated AI WebP assets exist in `frontend/public/food/ai/`.
- **`.github/workflows/frontend-quality.yml`**: Runs on frontend/dishes dataset changes or manual dispatch — checks photo manifest coverage (`node scripts/check-photo-coverage.mjs`), fetches optional free-license JPG photos (`npm run photos`), builds frontend, uploads `food-photo-review` artifact, and verifies `imported === mapped`.

---

## Known Limitations

1. **In-memory SSE order fanout:** `backend/simulator.py` stores active order SSE subscriber queues in an in-memory dict (`_order_subscribers`), so real-time push updates assume a single backend worker process.
2. **Audit logging:** External MCP calls now record `mcp:`-prefixed events, internal agent calls record unprefixed events, and the Insights endpoint uses user-scoped aggregates. The earlier double-counting gap is addressed.
3. **Transport security:** CORS is configurable via `ALLOWED_ORIGINS`; the Render blueprint uses same-origin access. DNS rebinding protection remains disabled in the MCP SDK setup. Restrict access at a trusted HTTPS proxy and verify host/origin policy before deployment.
4. **Static city coordinates:** Haversine ETAs use 6 city-center coordinates in `backend/guardrails.py` (`CITY_CENTERS`) rather than street-level geocoding.
5. **Allergen data is declaration-based:** Screening enforces declared allergen metadata from `dishes.json` and is explicitly not a medical guarantee against kitchen cross-contamination.
6. **Fresh 40-intent eval not yet re-run:** `evals/latest_results.json` is a historical 25-intent snapshot; running a fresh 40-intent evaluation requires `GEMINI_API_KEY`.
7. **Browser-dependent voice API:** Voice input/output relies on Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` and `speechSynthesis`), whose availability and Indian-language quality vary by browser/OS.
8. **Fallback photo library size & licensing review:** While the active UI serves 12 optimized studio WebP plates (`0.38 MB`), the optional Wikimedia/free-license JPG set under `frontend/public/food/*.jpg` (48 files, `7.47 MB`) exists for the photo-coverage workflow and requires manual subject/license review before public redistribution.
9. **Local SQLite default & single-replica JWT config:** `APP_ENV=production` now rejects the development JWT secret or any secret shorter than 32 characters. Use a unique secret and persistent PostgreSQL.

---

## AI Usage Log

- AI coding assistants were used for backend/frontend scaffolding, test-suite expansion (`tests/test_security_edge_cases.py`, `tests/mcp_remote_smoke.py`), media optimization scripts, documentation updates, and cohesive AI studio food photography assets (`frontend/public/food/ai/*.webp`).
- Deterministic safety logic, authorization checks, concurrency replay protection, and automated tests are enforced directly in Python/SQL code and verified via `pytest -v tests` (19/19) and `tests/mcp_remote_smoke.py` (18/18 steps).
- Historical LLM evaluation metrics (`evals/latest_results.json`) are kept clearly separated from verified deterministic test results.

## Submission-day additions (27 December 2026)

- MCP Workflow Studio: live `resources/list`, `resources/read`, `prompts/list`, `prompts/get`, and a guided read-only discovery chain. The UI negotiates a protocol version and sends `notifications/initialized`; no automatic cart or checkout writes occur.
- Insights: lifetime user-scoped aggregates, distinct external MCP audit source, strict results preferred over the historical snapshot, per-intent results and actual evaluation timestamps when available.
- Deployment: production JWT validation; Docker builds use committed photo assets. All workspace tabs have distinct headings and complete sidebar navigation.
- AI assistance on submission day: ChatGPT assisted with MCP UI, audit attribution, strict evaluation display, production config, regression tests and documentation. Final browser/hosting/LLM verification remains the developer's responsibility; see [SUBMISSION.md](SUBMISSION.md).
