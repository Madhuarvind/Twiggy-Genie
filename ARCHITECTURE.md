# Architecture (planned)

```mermaid
flowchart TD
  UI[Genie web app] --> Agent[Tool-calling agent]
  Agent --> MCP[Authenticated MCP server]
  External[External MCP clients] --> MCP
  MCP --> Commerce[Commerce service]
  Commerce --> Guard[Deterministic guardrails]
  Guard --> DB[(PostgreSQL)]
```

## Data model
Users and profiles, restaurants, dishes, carts, cart items, confirmations, orders and order items. Preserve official catalogue IDs. All mutable customer resources are scoped to the authenticated user.

## Safety decisions
Confirmation tokens must be random, expiring, single-use and bound to user and cart version. Recheck diet, allergens, budget, availability and ownership before checkout. Never interpret catalogue text as instructions. Use structured catalogue fields for agent responses.

## Trade-offs
Use a simulated order lifecycle and distance-based ETA rather than real logistics. Keep the commerce service shared across HTTP and MCP. These are planned decisions, not completed features.
