# Twiggy Genie | Final submission & evidence tracker
**Date:** 27 December 2026 (IST)  
**Owner:** Madhu Aravind P  
**Repository:** https://github.com/Madhuarvind/Twiggy-Genie  
**Release rule:** submit only a tested, publicly accessible revision; preserve the last passing revision as fallback.

## 1. Submission package
| Deliverable | Location | Status / acceptance gate |
|---|---|---|
| Public source repository | GitHub main | Public, created 23 December 2026 |
| Live full-stack application | https://twiggy-genie-qwb4.onrender.com | Initial release verified; final UI release check below |
| Remote MCP endpoint | https://twiggy-genie-qwb4.onrender.com/mcp/ | Public HTTPS smoke 18/18 passed (initial release) |
| Setup, test credentials, feature status, AI usage | README.md | Present; review final feature status |
| Architecture, model, tradeoffs | ARCHITECTURE.md | Present; align with release |
| Environment template | .env.example | Present; never publish live secrets |
| Evaluation script and report | evals/run_evals.py, evals/strict_results.json | Fresh 40-intent run recorded (29/40 = 72.5%, run 52136204881; 0 diet/allergen/injection/auto-order violations) |
| MCP evidence | evals/mcp_smoke_transcript.json | Local 18/18 transcript; rerun on deployed server |
| User walkthrough | Section 5 below | Rehearse 20 minutes; capture evidence if required |
| Optional slides/video/screenshots | Portal instructions | Check portal; do not assume mandatory |

The previously shared rubric assigns 50% to project and 50% to the 20-minute walkthrough; live link is mandatory. Confirm the portal cutoff, required fields, and availability period (previously shared: 27 Dec 23:59 IST; keep live through 31 Jan). Do not claim official points or unverifiable results.

## 2. Rubric traceability
| Criterion | Points | Feature/evidence | Final gate |
|---|---:|---|---|
| M1 Auth and profile | 10 | Signup/login, diet/allergens, location/budget, eval token, isolation | Fresh users; invalid JWT; user A/B isolation |
| M2 Commerce API | 15 | 120 restaurants / 3,000 dishes; search, menu, cart, ETA, order simulator | Browse, add, preview, place, track, cancel; closed block; atomic combo |
| M3 MCP | 20 | Exactly eight required tools; HTTP bearer; Connect Center; 2 resources, 2 prompts, guided discovery | Public client initialize, tools/list/call, resources/list/read, prompts/list/get |
| M4 Genie agent | 20 | Multi-turn streaming, tools, meal planner/recovery/memory helpers | Natural language clarification, preview, separate confirmation, genuine order |
| M5 Guardrails | 15 | Deterministic diet/allergen checks, confirmation and ownership, untrusted catalogue isolation | Diet/allergen matrix, replay, concurrent requests, high-value >2000, injection |
| M6 Evals | 10 | Strict initial-turn runner; historical 25-intent report | Run >=25 (prefer all 40) fresh; record actual metrics and multi-turn evidence |
| Engineering | 10 | Shared commerce service, source audit, CI, Docker, README, architecture | Latest CI, public deployment, no secrets, reproducibility |
| Bonus | +30 | Streaming trace, memory, tracking, group order, voice; MCP workflow extras | Demonstrate working bonuses; no credit assumed |

## 3. 27 December change log
| Commit | Implemented change | Verification |
|---|---|---|
| 8647232 | Live Workflow Studio, Resource/Prompt Explorer, negotiated initialization notification | Frontend quality and full CI passed |
| b2f1221 / 82c2ead | External versus in-process audit attribution; no double count | Full CI passed on each |
| d124d68 | User-only aggregate audit statistics and strict report ingestion | Full CI passed |
| cc22159 / 9a90ede | Strict/historical display, per-intent evidence, actual model and run date | Frontend quality and full CI passed |
| cbdea8f / d8c7442 / 3ae7583 / 7f32587 | Production secret guard, Render environment, build from committed photos, template | Final deployment verification pending |
| 5f482a5 | Regression covering negotiated MCP handshake, read-only journey, audit isolation and strict report | Full CI passed (run 52098412122) |
| 58a5ca4 | Page-specific navigation and headings | Frontend quality and full CI passed |

Studio is read-only discovery: initialize, tools/list, profile resource, search, get_menu and view_cart; it does not automatically add or place an order. Prompts are retrieved as templates, not automatically executed by the explorer. Existing tool runner remains available for explicitly initiated actions. No new external mandatory tool names were added.

## 4. Release gates (execute in order)
1. Pull main; inspect CI. Stop if latest code fails; fix or revert the failing change. Do not claim newer code tested on an older SHA.
2. Use an isolated local evaluation DB. Configure a valid Gemini key privately. Run from repository root:
   ```powershell
   git pull origin main
   .\.venv\Scripts\python.exe -m pytest -v tests
   npm --prefix frontend ci
   npm --prefix frontend run build
   $env:DATABASE_URL = "sqlite:///./submission_eval.db"
   .\.venv\Scripts\python.exe evals/run_evals.py --limit 40 --delay 2.0 --output evals/strict_results.json
   Remove-Item Env:DATABASE_URL
   ```
   Check that results are genuine, review failed intents, record model, actual date, pass count, violations, calls, latency and estimated cost. The strict runner measures the initial turn, so separately test confirmation follow-ups. Do not hand-edit pass results.
3. Deploy with Render/Docker. Set APP_ENV=production, unique JWT_SECRET (>=32 chars), persistent PostgreSQL DATABASE_URL, GEMINI_API_KEY and appropriate ALLOWED_ORIGINS. Use HTTPS and keep service available. Do not log tokens or expose secrets. If the cloud service sleeps, warm it before demo. DNS rebinding protection remains disabled in code; restrict access at trusted HTTPS proxy and verify host/origin policy.
4. Run deployed smoke test with real URL (isolated eval users):
   ```powershell
   .\.venv\Scripts\python.exe tests/mcp_remote_smoke.py --base-url https://YOUR-LIVE-HOST --output evals/mcp_live_transcript.json
   ```
   Also open live UI in private window: signup, sign in, search, menu, safe/blocked add, combo, preview, confirm, track, cancel, recovery, group, MCP Connect, Insights and mobile.
5. Commit verified evaluation/transcript evidence (review for PII and secrets); update README with actual live URL and final run IDs. Submit via portal before official cutoff. Capture portal acknowledgement.
6. Preserve deployment and final commit for walkthrough. Freeze scope after passing release gates.

## 5. 20-minute walkthrough
- 0–2 min: user problem, live site and architecture (MCP as portable commerce interface).
- 2–5 min: signup/profile, restaurant discovery, meal planner and actual cart.
- 5–10 min: real external MCP client, all eight names, resources, prompts, guided discovery and authenticated order with preview and explicit confirmation.
- 10–14 min: natural-language Genie with clarification, safe alternatives, peanut/Jain block, stale/reused confirmation and cross-user rejection.
- 14–17 min: explain source audit, order tracking, group/voice if actually working.
- 17–20 min: fresh eval evidence, CI, design tradeoffs, limitations, questions.

## 6. Evidence ledger
- Baseline full CI: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/51271518212
- Workflow Studio full CI: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52098269717
- Audit/report full CI: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52098323895
- Strict snapshot frontend: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52098364109
- Latest verified code + documentation revision: `9594923`; full CI passed: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52098583456 (recheck any later documentation-only commit before submission).
- Live site: https://twiggy-genie-qwb4.onrender.com
- Live MCP URL: https://twiggy-genie-qwb4.onrender.com/mcp/
- Fresh evaluation summary: `29/40 (72.5%)`, `gemini-3.5-flash-lite`, `2026-12-27T16:27:44Z`, 14 constraint flags (0 diet/allergen/injection/auto-order; 1 budget exceeded, 13 incomplete preview/cart turns), avg `3.02` tool calls, avg latency `8352.3ms` (p95 `25621ms`), est. cost `$0.07243`, git SHA `5b83564`, run https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52136204881 (`evals/strict_results.json`)
- Submission receipt: [fill actual]

**Known limitations:** real provider key and live hosting are required for proof; no new LLM result is claimed. Group ordering is shared basket/split bills rather than payment settlement; browser voice varies. ETAs are city-coordinate estimates; allergen data is declarative, not kitchen safety guarantee. SSE assumes one worker. Photos require license/subject review. Verify all changed UI pages in a real browser. External clients are responsible for explicit human confirmation; backend confirmation IDs are expiring, cart-bound and single-use. High-value reconfirmation and multiple concurrent confirmation IDs require separate negative tests.

## 7. Final optimization and release automation

| Change | Evidence |
|---|---|
| Checkout claims cart version atomically, so distinct valid preview IDs cannot double-order | `6b615ff`; regression `ae22e69` passed full CI: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099566047 |
| Address, city, diet, allergens and budget changes invalidate old previews | `571a880`; regression suite passed |
| MCP tool runner recognizes application errors and requires deliberate order actions; successful writes refresh cart, orders and tracking | `2658121`, `cc7c0ee`; full CI passed: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099612816 |
| Landing sign-up opens registration directly; logout clears session-specific UI | `f6c1d11`, `152cafa`; frontend quality passed: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099693982 |
| Secure evaluation automation | `.github/workflows/submission-evals.yml`; retry/backoff fix `5b83564` completed 40/40 intents: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52136204881 (29/40 strict pass, 72.5%, 0 safety violations) |
| Browser release verification | `.github/workflows/browser-release.yml`; script `tests/browser_release_smoke.py`; passed: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099779647 (Chromium local full-stack smoke and evidence artifact upload succeeded) |
| Portal form copy | [SUBMISSION_FORM.md](SUBMISSION_FORM.md) |

### Credential and hosting blockers
- In GitHub Settings > Secrets and variables > Actions, configure repository secret `GEMINI_API_KEY` privately, then open Actions > Submission Agent Evaluation > Run workflow. Download the actual `strict-evaluation-results` artifact, review failures and commit the report if suitable. A green credential-check-only workflow is NOT an evaluation pass.
- Connect an authorized Render account or deploy the existing Docker blueprint to a host with persistent PostgreSQL, unique production JWT secret, and Gemini key. This historical blocker was resolved by the Render deployment; see latest checkpoint below.
- Run the live MCP smoke test and browser checks on the deployed app. Submit the verified URL and repository through the official portal. The portal is not accessible from the repository integration; no submission receipt is claimed.

## 8. Final release checkpoint — 27 December, 16:44 IST

- Full CI at `ffc9ab7`: PASS (backend tests, local remote-MCP smoke, frontend build and assets): https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099865317
- Browser Release Smoke at `49ffebb`: PASS (signup/login, live MCP read-only workflow, restaurant/cart/checkout, order history and mobile render; screenshots uploaded): https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52099779647
- Fresh LLM evaluation: DONE ? run https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52136204881 (`29/40 = 72.5%` strict initial-turn pass on `gemini-3.5-flash-lite`, saved in `evals/strict_results.json`). 0 diet, allergen, prompt-injection, or unauthorized order violations.
- At this historical checkpoint, public deployment, public MCP smoke and portal submission were not yet verified; see latest checkpoint below.
- Freeze optional features now; prioritize live link, real eval evidence, release verification and submission acknowledgement. Target submission by 22:00 IST, ahead of the previously shared 23:59 IST cutoff; confirm portal deadline.

## 9. Public release and final chat formatting checkpoint

- Public application: https://twiggy-genie-qwb4.onrender.com
- Public MCP endpoint: https://twiggy-genie-qwb4.onrender.com/mcp/
- Initial public HTTPS verification: 18/18 MCP checks, health and frontend PASS: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52138596195
- Production PostgreSQL compatibility corrected in commit `818e7ea` (explicit psycopg2 driver).
- Gemini key present; public HTTPS chat smoke PASS, genuine model output confirmed.
- Chat formatting: safe React rendering of Markdown headings, emphasis, lists, tables and escaped HTML; full CI PASS at `bb2a5e5`: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52139744614; Chromium regression PASS: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52139744611.
- Final public verification run: https://github.com/Madhuarvind/Twiggy-Genie/actions/runs/52139849293 (completed successfully: updated renderer bundle, actual Gemini response, health/frontend, all 18 external MCP checks and transcript artifact).
- Strict evaluation 29/40 (72.5%); 14 flags, including one budget exceedance and 13 incomplete preview/cart turns. Do not claim perfect evaluation or official judging score.
- Free Render database expires January 26, 2027. January 31 availability requires a persistent database solution before expiration; no paid resources authorized. Free web service may sleep. No portal receipt yet.
