# Twiggy Genie

AI-powered food ordering over MCP, built for India AI Open Round 2.

## Planned architecture
React/Next.js frontend, FastAPI commerce backend, PostgreSQL, official Python MCP SDK and a tool-calling LLM.

## Status
Project initialization. No features or evaluation scores are claimed yet.

## Required interface
`POST /api/eval/token`, authenticated Streamable HTTP `/mcp`, and eight tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.

## Safety
Server-side diet, allergen, budget, ownership and confirmation checks. Restaurant descriptions are untrusted data.

## AI usage
ChatGPT assisted with architecture and initial repository setup. Implementation and test evidence will be documented as work progresses.
