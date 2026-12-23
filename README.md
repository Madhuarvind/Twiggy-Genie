# Twiggy Genie

AI-powered food ordering over MCP, built for India AI Open Round 2.

## What Was Built
- **Twiggy Commerce API (`backend/`)**: FastAPI + SQLAlchemy (SQLite locally or PostgreSQL in production), seeded with all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) from `data/twiggy_genie_v1/`. Includes auth, user profiles, distance-based ETA, cart versioning, confirmation tokens, and an async order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **Authenticated MCP Server (`/mcp`)**: Built with the official Python MCP SDK (`mcp.server.mcpserver.MCPServer`, Streamable HTTP), enforcing per-user Bearer JWT authentication and exposing the 8 required tools:
  `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Genie Web App (`frontend/`)**: React + TypeScript + Tailwind CSS with SSE streaming chat, collapsible tool-call trace, live cart panel, order preview/confirmation flow, live SSE order-status tracker, and Web Speech API voice input/output.
- **Deterministic Server-Side Guardrails (`backend/guardrails.py`, `backend/commerce.py`)**: Enforces diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergen exclusions, closed-restaurant blocking, single-use expiring `confirmation_id` bound to user & cart version, extra confirmation above ₹2,000, and prompt-injection sanitization on restaurant descriptions.

## Feature Status
- **M1 Auth & Profile**: Implemented (`POST /api/auth/signup`, `POST /api/auth/login`, `GET/PUT /api/profile`)
- **M2 Commerce API**: Implemented (filters, Haversine ETA, cart, order lifecycle simulator, closed-restaurant block)
- **M3 MCP Server**: Implemented (`/mcp` Streamable HTTP with Bearer auth and all 8 tools)
- **M4 Genie Agent**: Implemented (multi-turn Gemini tool-calling agent with clarifying questions and confirmation flow)
- **M5 Guardrails in Code**: Implemented (diet, allergens, >₹2,000 confirmation, closed restaurants, injection sanitization)
- **M6 Evals**: Implemented in `evals/run_evals.py` (requires `GEMINI_API_KEY` to run live LLM evaluation)
- **G1–G3 & Bonus**: Streaming replies + tool-call trace (G1), past-order preference memory (G2), live SSE order tracking in chat (G3), English/Hinglish + voice ordering (Bonus)

## Local Setup

1. **Configure environment**
   ```bash
   cp .env.example .env
   # Set JWT_SECRET and GEMINI_API_KEY in .env
   # Leave DATABASE_URL as sqlite:///./twiggy.db for zero-config local run, or set a Postgres URL
   ```

2. **Backend**
   ```bash
   python -m venv .venv
   # Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn backend.main:app --reload --port 8000
   ```

3. **Frontend (dev mode)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Or build `frontend/dist` (`npm run build`) and FastAPI will serve the full app at `http://127.0.0.1:8000`.

## Test Logins & Automated Eval Token
- **Demo UI Login**: `demo@twiggy.in` / `twiggy123` (Bengaluru, Veg, Peanut allergen, ₹500 budget)
- **Automated Eval Token**:
  ```bash
  curl -X POST http://127.0.0.1:8000/api/eval/token \
    -H "Content-Type: application/json" \
    -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
  ```
  Use the returned `{"token": "..."}` as `Authorization: Bearer <token>` against `/mcp` or `/api/*`.

## Tests & Evals

**Historical baseline:** the results below predate stricter task-evidence checks and checkout hardening. They are not a verified score for the current revision. Run `python evals/run_evals.py --limit 40` to generate `evals/strict_results.json`. Regression tests must also be rerun.
- **Unit & Integration Tests** (`pytest -v tests/test_commerce_and_mcp.py`): **5/5 passed**
- **End-to-End Agent Evals** (`python evals/run_evals.py --limit 25 --delay 2.0`, model `gemini-3.5-flash-lite`):
  - **Intents evaluated**: 25
  - **Task success rate**: 100.0% (25/25)
  - **Constraint violations**: 0
  - **Average tool calls / intent**: 2.68
  - **Average latency**: 11,280.4 ms (p95: 30,490 ms, includes free-tier 15 RPM backoff retries)
  - **Token usage & estimated cost**: 222,310 input + 3,818 output tokens (~\$0.0356 total)
  - Full per-intent trace saved in `evals/latest_results.json`.

## AI Usage Log
- Assisted with backend scaffolding, React/Tailwind UI components, pytest suite, and eval harness design. Initial local verification was reported by the developer; subsequent ChatGPT-assisted security and evaluation patches require fresh verification.

## Food photography and UI

The photo manifest covers all 47 base dish names (3,000 catalogue records); this is mapping coverage, not verified photograph availability. Run `cd frontend`, `node scripts/check-photo-coverage.mjs`, `npm run photos`, then `npm run build`. The importer downloads free-license candidate JPEGs into `public/food`, writes actual source credits and a coverage report, and uses exact dish lookup rather than cuisine-wide substitutions. Run `npm run photos -- --strict` to fail on missing images. Visually review the imported images for subject, quality and licensing before submission; some article lead images may need replacement. Missing images use compact text-only cards. GitHub Actions checks build and asset coverage; download its `food-photo-review` artifact to inspect the files. No new benchmark metrics or browser verification are claimed.
