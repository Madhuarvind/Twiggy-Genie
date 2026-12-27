# Twiggy Genie — Submission form copy and evidence
Prepared 27 December 2026. Use these answers where they match the actual portal fields. Do not submit placeholders as URLs or claim unverified results.

## Project title
Twiggy Genie — Order food from any AI assistant, over MCP

## Short description
Twiggy Genie is an MCP-first simulated food-commerce platform connecting a React customer application and external AI assistants to the same authenticated FastAPI commerce engine. It supports safe restaurant discovery, personalized meal planning, cart management, expiring order previews, explicit confirmation, order tracking, cancellation, group baskets and real-time operational insights.

## Problem and innovation
Traditional food-delivery applications require customers to navigate a dedicated interface. Twiggy Genie exposes eight authenticated Model Context Protocol tools so a compatible assistant can discover and execute the commerce journey using natural language. Deterministic diet, allergen, restaurant availability, ownership and confirmation checks are enforced in shared backend services rather than relying exclusively on the language model.

## Technical implementation
- React, TypeScript, Vite and Tailwind customer workspace with authentication, profile, restaurants, menus, AI chat, meal planner, cart, orders, MCP Connect and Insights.
- FastAPI, SQLAlchemy, PostgreSQL-ready persistence (SQLite local), official Python MCP SDK with Streamable HTTP and per-user bearer authentication.
- Gemini tool-calling agent, in-process shared tool adapter, SSE responses and tracking.
- 120 restaurants and 3,000 dishes using official dataset IDs, across six Indian cities.
- Eight mandatory tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.
- Two MCP resources and two prompt templates; guided read-only workflow studio, response inspection and redacted session transcript.
- Deterministic safety, cart-version and token-based concurrency protection, atomic meal combo, personalization, alternatives and audit telemetry.

## Innovation highlights
1. Real external MCP interoperability, not only a chat UI.
2. Shared guardrails across web, internal agent adapter and remote MCP.
3. Explainable deterministic meal optimization and recovery.
4. Read-only MCP workflow exploration with live latency and authenticated resources.
5. Operational evidence via CI, regression tests, redacted smoke transcript and genuine eval-report ingestion.

## Submission links
- Public source: https://github.com/Madhuarvind/Twiggy-Genie
- Architecture: https://github.com/Madhuarvind/Twiggy-Genie/blob/main/ARCHITECTURE.md
- Setup and demo credentials: https://github.com/Madhuarvind/Twiggy-Genie/blob/main/README.md
- Release and rubric tracker: https://github.com/Madhuarvind/Twiggy-Genie/blob/main/SUBMISSION.md
- Historical local MCP proof: https://github.com/Madhuarvind/Twiggy-Genie/blob/main/evals/mcp_smoke_transcript.json
- Live application: https://twiggy-genie-qwb4.onrender.com
- Live MCP endpoint: https://twiggy-genie-qwb4.onrender.com/mcp/
- Fresh evaluation report: https://github.com/Madhuarvind/Twiggy-Genie/blob/main/evals/strict_results.json (run https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52136204881 ? 29/40 strict pass, 72.5%, 0 diet/allergen/injection/auto-order violations)

## Verification and limitations
Local external Streamable HTTP smoke transcript records 18/18 successful checks, including all eight tools, authentication, confirmation replay blocking and cross-user order isolation. Latest checkout regression CI passed including distinct-confirmation concurrency and profile-change invalidation. See SUBMISSION.md for exact run links. Do not label the historical 25-intent snapshot as a fresh score. The fresh 40-intent strict initial-turn benchmark executed on GitHub Actions (run 52136204881, `gemini-3.5-flash-lite`, `2026-12-27`): 29/40 passed (72.5%), 14 total constraint flags (0 diet, allergen, injection, or unauthorized-order violations; 1 budget exceeded, 13 incomplete preview/cart turns), avg 3.02 tool calls, avg latency 8352.3ms, p95 25621ms, est. cost $0.07243. Initial public HTTPS verification passed all 18 external MCP checks: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52138596195. Final chat-formatting release verification: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52139849293 (check final conclusion). Free PostgreSQL expires January 26, 2027; availability through January 31 is not assured.

Delivery and commerce are simulated from the supplied dataset; no real payments or delivery are performed. Allergen screening depends on declared dataset metadata and is not a cross-contamination guarantee. Browser voice support varies. ETAs use simulated prep and travel calculations. Current group experience supports shared basket and split totals, not payment settlement. No official judging score is claimed.

## AI use disclosure
AI coding assistance was used to scaffold, review, implement and refine backend and frontend features, expand security and integration tests, optimize visual assets, and prepare technical documentation. The developer must understand and explain the implementation and run final live verification.

## Demo account (seeded demonstration only)
Email: demo@twiggy.in
Password: twiggy123
Use fresh signup or /api/eval/token for isolated tests. Never share production JWTs, API keys or database credentials.
