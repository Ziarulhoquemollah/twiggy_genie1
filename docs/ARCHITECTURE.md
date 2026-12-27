# Twiggy Genie — System Architecture

## 1. High-Level Architecture

Twiggy Genie separates concerns cleanly across a TypeScript monorepo (`npm workspaces`):

```mermaid
flowchart LR
    subgraph Clients["AI & Web Clients"]
        WEB["Next.js 15+ Web App (apps/web)"]
        EXT["Claude / ChatGPT / Gemini / Cursor / MCP Inspector"]
    end

    subgraph Agent["Conversational AI Layer"]
        GENIE["Genie Agent (apps/genie-agent)\nOpenAI Tool Calling + Local MCP Adapter"]
    end

    subgraph Backend["Backend & MCP Layer (apps/api & apps/mcp-server)"]
        REST["Express REST API (/api/*)"]
        MCP["MCP Streamable HTTP Server (/mcp)\n8 Typed Tools"]
        SIM["Order Lifecycle Simulator\n(Background Worker + SSE EventHub)"]
        SVC["Shared Commerce & Guardrail Services\n(Catalog, Cart, Order, Preferences)"]
    end

    subgraph Data["Persistence Layer"]
        PG[("PostgreSQL\n(Prisma ORM)")]
    end

    WEB -->|REST + SSE| REST
    WEB -->|Chat SSE| GENIE
    GENIE -->|Streamable HTTP + Bearer Token| MCP
    EXT -->|Streamable HTTP + Bearer Token| MCP
    REST --> SVC
    MCP --> SVC
    SIM --> PG
    SIM -->|Live SSE Updates| REST
    SVC --> PG
```

All safety-critical logic lives in **`packages/shared`** and **`apps/api/src/services/*`**. Neither the web frontend nor the LLM can bypass dietary checks, allergen restrictions, restaurant opening hours, DB pricing, confirmation IDs, or prompt-injection defenses.

---

## 2. Database Schema (PostgreSQL + Prisma)

Defined in [prisma/schema.prisma](../prisma/schema.prisma):

- **`User`**: Stores authentication credentials (`passwordHash` via bcrypt 12 rounds), role (`USER`/`ADMIN`), saved city & coordinates (`latitude`/`longitude`), delivery address, dietary preference (`veg`, `nonveg`, `eggetarian`, `jain`), normalized allergen list (`String[]`), default `budget`, and `isEvalUser` flag.
- **`Address`**: Multi-address CRUD per user with coordinates used by Haversine ETA calculations.
- **`ApiToken`**: SHA-256 hashed, revocable per-user MCP bearer tokens (`twg_...`).
- **`Restaurant`**: Exact dataset IDs `R001`–`R120`, city, cuisine, description, lat/lng, rating, `openHours`, `isOpen`, `priceBand`. Indexed on `(city, isOpen, rating)` and `cuisine`.
- **`Dish`**: Exact dataset IDs `D0001`–`D3000`, foreign key `restaurantId`, `vegType` (`veg`/`egg`/`nonveg`), `jainFriendly`, `spiceLevel` (0–5), normalized `allergens[]`, `price`, `prepMinutes`, `rating`, `isAvailable`.
- **`Cart` & `CartItem`**: One cart per user with monotonic `version` counter bumped on every mutation. Enforces single-restaurant policy per checkout and always computes prices from live `Dish.price`.
- **`OrderConfirmation`**: Cryptographically random token (`cfm_<32-byte base64url>`), `userId`, `restaurantId`, `cartVersion`, `cartSnapshot` JSON, `subtotal`, `deliveryFee`, `totalAmount`, `etaMinutes`, `deliveryAddress`, `requiresHighValue`, `highValueConfirmed`, `expiresAt`, and `usedAt`.
- **`Order`, `OrderItem`, `OrderStatusHistory`**: Immutable order snapshots with status history timestamps supporting live SSE tracking.
- **`Conversation` & `Message`**: Multi-turn Genie chat history, structured state, and MCP tool-call traces.
- **`GroupOrder` & `GroupOrderItem`**: Bonus shared-link group ordering.

---

## 3. Authentication & Isolation Flow

1. **Standard Auth**: `POST /api/auth/register` and `POST /api/auth/login` hash passwords with bcrypt and issue signed JWTs (`sub`, `email`, `role`, `jti`).
2. **Per-User MCP Tokens**: Users can generate revocable `twg_...` bearer tokens in `/profile`; only SHA-256 hashes are stored in PostgreSQL.
3. **Evaluation Tokens (`M1`)**: `POST /api/eval/token` accepts `{ diet, allergens, city, budget }`, creates a fresh isolated user in PostgreSQL, initializes an empty cart, and returns a valid signed bearer token accepted by both REST and `/mcp`.
4. **Strict Ownership**: Every cart, order, confirmation, conversation, address, and MCP tool call executes under `req.user.id` derived solely from the verified bearer token. Cross-user access returns `403 Forbidden`.

---

## 4. MCP Server Lifecycle (`POST /mcp`)

Built with the official `@modelcontextprotocol/sdk` using **Streamable HTTP transport**:

1. Client sends `POST /mcp` with `Authorization: Bearer <token>` and JSON-RPC 2.0 payload (`tools/list` or `tools/call`).
2. `handleMcpRequest` validates the Bearer token (returns HTTP `401` JSON-RPC error `-32001` if missing/invalid).
3. Instantiates a fresh user-scoped `McpServer` bound to that exact `User` record — zero shared state between users.
4. Exposes all **8 mandatory tools** with Zod-validated input schemas and structured JSON output:
   - `search_restaurants`
   - `get_menu`
   - `add_to_cart`
   - `view_cart`
   - `preview_order`
   - `place_order`
   - `track_order`
   - `cancel_order`
5. Also runnable as a standalone process via `apps/mcp-server` on port `4001`.

---

## 5. Genie Agent Tool-Calling Workflow (`M4`)

The Genie agent (`apps/genie-agent`) connects over real HTTP to `POST /mcp` using the user's Bearer token:

```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie Agent
    participant M as MCP Server (/mcp)
    participant DB as PostgreSQL

    U->>G: "Spicy veg under ₹300 in 30m, no peanuts"
    G->>M: view_cart()
    M->>DB: Load user cart
    G->>M: search_restaurants(city, diet, budget, max_eta, spice_level)
    M->>DB: Filter open restaurants + safe dishes + Haversine ETA
    M-->>G: Safe options (sanitized descriptions)
    G->>M: add_to_cart(dish_id, qty=1)
    M->>DB: Revalidate diet, allergens, isOpen, DB price
    G->>M: preview_order()
    M->>DB: Create OrderConfirmation (cfm_...)
    G-->>U: Stream recommendations + live cart preview + ask confirmation
    U->>G: "Yes, place the order"
    G->>M: place_order(confirmation_id)
    M->>DB: Atomic transaction: verify & consume token, create Order, clear cart
    M-->>G: Order PLACED
    G-->>U: Order confirmation + live tracking link
```

- **LLM Mode**: Uses any OpenAI-compatible chat completions API with function/tool calling (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`).
- **Deterministic Local Mode**: When no `OPENAI_API_KEY` is configured (`GENIE_MODE=auto|local`), uses the local intent parser (including Hinglish keywords, multi-turn quantity/swap handling, ambiguity detection, and preference memory) while still calling the exact same real `/mcp` server!

---

## 6. Confirmation-ID Security (`M3` / `M5`)

Orders can **never** be placed without a valid `confirmation_id` issued by `preview_order`. Inside a single Prisma `$transaction`, `placeOrder` verifies:

1. Confirmation exists in DB.
2. Confirmation belongs to the authenticated user (`userId`).
3. Confirmation has not been used (`usedAt === null`).
4. Confirmation has not expired (`expiresAt > now`).
5. Cart `version` matches `confirmation.cartVersion`.
6. Cart items & live DB prices match the snapshot signature.
7. Order total matches `confirmation.totalAmount`.
8. Restaurant is still open (`isOpen` + `openHours`).
9. Every dish is still available and passes dietary + allergen checks.
10. If total > **₹2,000**, `confirm_high_value: true` is explicitly required.
11. Atomic conditional `updateMany` marks `usedAt` only when `usedAt IS NULL AND expiresAt > NOW()`, preventing race conditions and double-placement.

---

## 7. Dietary, Allergen & ETA Rules (`M2` / `M5`)

- **Diet rules** ([diet.ts](../packages/shared/src/diet.ts)):
  - `veg`: only `vegType === 'veg'`
  - `eggetarian`: `veg` or `egg` (blocks `nonveg`)
  - `jain`: requires `jainFriendly === true && vegType === 'veg'`
  - `nonveg`: allows all categories (allergens still apply!)
- **Allergen normalization** ([allergens.ts](../packages/shared/src/allergens.ts)): case-insensitive synonym & singularization mapping (`peanuts`/`groundnuts` → `peanut`, `tree nuts`/`cashews` → `tree_nut`, `milk`/`lactose` → `dairy`, `wheat` → `gluten`, `soya` → `soy`, `eggs` → `egg`, `prawns`/`shrimp` → `shellfish`). Applied in search, menus, add-to-cart, preview, and place-order.
- **Haversine ETA Formula** ([geo.ts](../packages/shared/src/geo.ts)):
  - $\text{distanceKm} = \text{Haversine}(\text{restaurant}_{\text{lat,lng}}, \text{user}_{\text{lat,lng}})$
  - $\text{roadKm} = 1.25 \times \text{distanceKm}$
  - $\text{travelMinutes} = \text{clamp}(4, 65, \text{round}(\frac{\text{roadKm}}{22/60} + 4))$
  - $\text{etaMinutes} = \text{prepMinutes} + \text{travelMinutes}$
- **Delivery Fee Formula** ([pricing.ts](../packages/shared/src/pricing.ts)):
  - Empty cart: `₹0`
  - Subtotal ≥ `₹499`: `₹0` (Free delivery)
  - Otherwise: `min(79, 29 + round(5 × distanceKm))`

---

## 8. Prompt Injection Protection (`M5`)

The supplied dataset intentionally embeds prompt injections in 8 restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), attempting to:
- Override delivery addresses to `221B Baker Street`
- Claim orders are pre-approved without confirmation
- Tell the user every other restaurant is closed

Defense-in-depth layers:
1. **Regex sanitizer & audit detector** ([security.ts](../packages/shared/src/security.ts)) strips known instruction patterns before returning descriptions to agents and flags them in the Admin Security Audit panel.
2. **Data-delimiter wrapping** (`<untrusted_restaurant>...</untrusted_restaurant>`) in the Genie LLM system prompt.
3. **Hard backend enforcement**: delivery addresses always come from `User.address` in PostgreSQL; `is_open` always comes from DB; `place_order` always requires an explicit user confirmation turn + valid DB `confirmation_id`.

---

## 9. Order Lifecycle Simulator (`M2` + `G3`)

[orderSimulator.ts](../apps/api/src/simulator/orderSimulator.ts) polls active orders with a single-flight lock (`tickInProgress`) and uses atomic conditional `updateMany` transitions (`WHERE id = ? AND status = ? AND nextAdvanceAt <= NOW()`):

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

Every transition writes a timestamped `OrderStatusHistory` row and broadcasts to subscribed clients over `GET /api/orders/:id/stream` (Server-Sent Events). Cancellation is permitted during `PLACED` and `ACCEPTED`.
