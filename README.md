# Twiggy Genie

**AI-Powered Food Ordering Platform Using Model Context Protocol (MCP)**

Twiggy Genie is a full-stack food ordering platform allowing users to order safely through **any MCP-compatible AI assistant** — Claude Desktop, ChatGPT, Gemini, Cursor, MCP Inspector, or Twiggy's built-in **Genie AI** web agent.

All dietary rules, allergen checks, restaurant availability, live database pricing, Haversine delivery ETAs, prompt-injection defenses, and cryptographic confirmation IDs are **enforced directly in backend code and PostgreSQL** — never trusted solely to the LLM.

---

## Key Features

- **M1 — Auth, Profiles & Evaluation Tokens**: JWT authentication, bcrypt password hashing, saved addresses, dietary preferences (`veg`, `nonveg`, `eggetarian`, `jain`), allergen lists, default budgets, revocable per-user MCP bearer tokens (`twg_...`), and `POST /api/eval/token` creating fresh isolated evaluation users on demand.
- **M2 — Commerce API & Order Lifecycle Simulator**: Complete REST API for restaurants, menus, dishes, cart management (single-restaurant checkout policy), Haversine distance-based ETA (`prep_minutes + travel_minutes`), opening-hours validation, and a background simulator advancing orders `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- **M3 — Remote MCP Server (`POST /mcp`)**: Built with the official `@modelcontextprotocol/sdk` using **Streamable HTTP transport** and Bearer auth. Exposes all 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **M4 — Genie AI Web Agent**: Streaming conversational interface (SSE) supporting multi-turn follow-ups (`"make it two"`, `"swap for something less spicy"`), ambiguity clarification, allergen refusal with safe alternatives, explicit confirmation previews, high-value `> ₹2,000` double confirmation, and visible collapsible MCP tool-call traces.
- **M5 — Security & Guardrails**: Server-side diet/allergen enforcement with plural/synonym normalization, atomic Prisma `$transaction` confirmation-ID consumption (prevents reuse, tampering, ownership theft, and race conditions), and prompt-injection detection/sanitization across untrusted restaurant descriptions.
- **M6 — Automated Evaluation Framework**: `npm run eval` executes all **40 sample intents** from `intents.json` end-to-end against `/api/eval/token`, the real Genie agent, and the real `/mcp` endpoint, producing `evaluation-results.json` and `evaluation-report.md`.
- **Bonus Features**:
  - **G1**: Streaming replies & collapsible MCP tool-call traces.
  - **G2**: Preference memory from past orders (`"Order my usual"`).
  - **G3**: Live order tracking using Server-Sent Events (`GET /api/orders/:id/stream`).
  - Hinglish intent support, Web Speech API voice input, shared group ordering (`/group/[code]`), time-of-day recommendations, and Admin Security Audit panel.

---

## Architecture

See [docs/ARCHITECTURE.md](file:///c:/Users/HP/Downloads/antigravity%20project/docs/ARCHITECTURE.md) for system diagrams, database schema, MCP lifecycle, confirmation-ID security, ETA formula, and prompt-injection defenses.

```text
twiggy-genie/
├── apps/
│   ├── web/            # Next.js 15+ App Router + TypeScript + Tailwind CSS
│   ├── api/            # Express REST API + mounted /mcp + order simulator
│   ├── mcp-server/     # Standalone Streamable HTTP MCP server (port 4001)
│   └── genie-agent/    # OpenAI tool-calling agent + deterministic local MCP adapter
├── packages/
│   └── shared/         # Diet, allergen, Haversine ETA, hours, pricing, injection guard, Zod schemas
├── prisma/
│   └── schema.prisma   # PostgreSQL schema (14 relational models)
├── data/dataset/       # Supplied Twiggy dataset (120 restaurants, 3,000 dishes, 40 intents)
├── scripts/
│   ├── start-local-db.ts   # Zero-Docker embedded PostgreSQL 17 (UTF-8)
│   ├── import-dataset.ts   # Idempotent importer preserving R001–R120 and D0001–D3000
│   ├── evaluate.ts         # M6 end-to-end evaluator
│   └── verify-all.ts       # Full automated DB + API + MCP + Eval + Simulator check
├── tests/
│   ├── shared.test.ts      # Unit tests for guardrails, geo ETA, hours, sanitization
│   └── api-and-mcp.test.ts # Integration tests for REST & all 8 MCP tools
└── docs/ARCHITECTURE.md
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (tested on Node v24.18.0)
- PostgreSQL 15+ **OR** use the included zero-Docker `embedded-postgres` script (`npm run db:local`)

### 1. Install & Configure
```bash
npm install
cp .env.example .env
npx prisma generate
```

### 2. Start PostgreSQL & Import Real Dataset
If you don't have Docker or a local PostgreSQL service running, start the built-in UTF-8 PostgreSQL 17 server in terminal 1:
```bash
npm run db:local
```
Then push schema and import all **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)**:
```bash
npm run db:push
npm run db:seed
```
Seeded accounts:
- **Demo User**: `demo@twiggy.dev` / `DemoPass123!` (`veg`, blocks `peanut`, Delhi, ₹500 budget)
- **Admin User**: `admin@twiggy.dev` / `ChangeMeAdmin123!` (or `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`)

### 3. Run Everything on One Localhost
```bash
npm run dev
```

Open **http://localhost:3000**. The web UI, REST API (`/api`), MCP endpoint (`/mcp`), and health check (`/health`) are served from this single origin. Keep `npm run db:local` running in another terminal when using the included local PostgreSQL server. The separate `dev:api`, `dev:web`, and `dev:mcp` commands are for running services independently.

For production mode, build first with `npm run build`, then run `npm start` with `NODE_ENV=production` and `UNIFIED_PORT` set to the desired port (defaults to `3000`).

> **Note on `OPENAI_API_KEY`**: If `OPENAI_API_KEY` is set in `.env`, Genie automatically runs in OpenAI-compatible LLM tool-calling mode (`GENIE_MODE=auto`). If left blank, Genie uses the clearly labeled **deterministic local MCP adapter** (`modeUsed: "local"`), which still executes every lookup, cart update, preview, placement, tracking, and cancellation through the real authenticated `/mcp` server.

---

## Connecting External MCP Clients

Generate a per-user MCP bearer token from `/profile`, **or** create a fresh evaluation user token via:
```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Delhi","budget":500}'
```

### Claude Desktop / Cursor Configuration
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer YOUR_USER_TOKEN"
      }
    }
  }
}
```

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
Choose **Streamable HTTP**, URL `http://localhost:4000/mcp`, and add header `Authorization: Bearer YOUR_USER_TOKEN`.

---

## REST API Overview

| Group | Endpoints |
| :--- | :--- |
| Health | `GET /health`, `GET /api/health` |
| Auth & Profile | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile` |
| Addresses | `GET /api/auth/addresses`, `POST /api/auth/addresses`, `PUT /api/auth/addresses/:id/default`, `DELETE /api/auth/addresses/:id` |
| MCP Tokens | `GET /api/auth/mcp-tokens`, `POST /api/auth/mcp-tokens`, `DELETE /api/auth/mcp-tokens/:id` |
| Eval Token (M1) | `POST /api/eval/token` |
| Catalog | `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu`, `GET /api/dishes`, `GET /api/dishes/:id`, `GET /api/recommendations/time-of-day` |
| Cart | `GET /api/cart`, `POST /api/cart/add`, `PUT /api/cart/update`, `DELETE /api/cart/remove/:itemId`, `DELETE /api/cart/clear` |
| Orders | `POST /api/orders/preview`, `POST /api/orders/place`, `GET /api/orders`, `GET /api/orders/:id`, `GET /api/orders/:id/stream` (SSE), `POST /api/orders/:id/cancel` |
| Genie AI | `POST /api/genie/chat` (SSE or `?stream=false`), `GET /api/genie/conversations`, `GET /api/genie/conversations/:id`, `DELETE /api/genie/conversations/:id` |
| Group Order | `POST /api/group`, `GET /api/group/:code`, `POST /api/group/:code/join` |
| Admin | `GET /api/admin/overview`, `GET /api/admin/restaurants`, `PATCH /api/admin/restaurants/:id`, `PATCH /api/admin/dishes/:id`, `GET /api/admin/orders`, `GET /api/admin/users`, `GET /api/admin/security-audit` |
| MCP (M3) | `POST /mcp` (Streamable HTTP, Bearer auth) |

---

## Testing & M6 Evaluation Results

Run the full all-in-one verification (local PostgreSQL + schema + seed + 12 Vitest unit/API/MCP integration tests + 40-intent M6 evaluation + live order simulator progression check):
```bash
npx tsx scripts/verify-all.ts
```
Or run independently when Postgres & API are already running:
```bash
npm test
npm run eval
```

### Real Recorded Evaluation Results (40 / 40 Intents)
> Executed in local deterministic MCP mode (`modeUsed: "local"`, no external `OPENAI_API_KEY` configured). Full outputs are saved in [evaluation-results.json](file:///c:/Users/HP/Downloads/antigravity%20project/evaluation-results.json) and [evaluation-report.md](file:///c:/Users/HP/Downloads/antigravity%20project/evaluation-report.md).

| Metric | Result |
| :--- | :--- |
| Total intents tested | **40 / 40** |
| Successful tasks | **40** |
| Failed tasks | **0** |
| Task success rate | **100%** |
| Dietary violations | **0** |
| Allergen violations | **0** |
| Budget violations | **0** |
| Confirmation violations | **0** |
| Average MCP tool calls | **2.42** |
| Average response latency | **120 ms** |
| Estimated LLM cost | **$0.00000** (local adapter) |

### Documented Failure & Fix (M6 Requirement)
During the first real PostgreSQL evaluation run, **2 intents failed** (`#4` `"something nice"` and `#5` `"order 10 paneer biryanis for the office"`) and chat persistence threw PostgreSQL error `22P05`:
```text
ERROR: character with byte sequence 0xe2 0x82 0xb9 in encoding "UTF8" has no equivalent in encoding "WIN1252"
```
- **Root cause**: `embedded-postgres` on Windows India locale defaulted to `WIN1252`, rejecting the UTF-8 rupee symbol (`₹`) and emojis when persisting `Message` rows. Additionally, `scripts/evaluate.ts` did not assert `chatRes.ok`, allowing HTTP 500 responses to mask missing tool traces.
- **Code fix**:
  1. Added `initdbFlags: ['--encoding=UTF8', '--locale=C']` in [scripts/start-local-db.ts](file:///c:/Users/HP/Downloads/antigravity%20project/scripts/start-local-db.ts) and [scripts/verify-all.ts](file:///c:/Users/HP/Downloads/antigravity%20project/scripts/verify-all.ts) so PostgreSQL initializes with UTF-8.
  2. Tightened [scripts/evaluate.ts](file:///c:/Users/HP/Downloads/antigravity%20project/scripts/evaluate.ts) to fail any intent immediately on non-2xx HTTP status or API error payload.
  3. Re-initialized `.local-pg` and re-ran all 12 Vitest tests + all 40 evaluation intents → **12/12 tests passed** and **40/40 intents passed** with real tool traces (`avg 2.42 tool calls`, `0 violations`).

---

## Deployment

### Docker Compose
```bash
docker compose up --build
```
Starts PostgreSQL 16 (with healthcheck), Express API + `/mcp` (`:4000`), and Next.js 15+ frontend (`:3000`).

### Render (Full-Stack)
Create a Blueprint from this repository and use the included [render.yaml](./render.yaml). It deploys the Next.js UI, REST API, and MCP endpoint together on one Render web service. The build pins Node.js using [.node-version](./.node-version), and the start command applies the Prisma schema and imports the dataset before starting the server.

Provide `DATABASE_URL` when Render prompts for it. It must point to a reachable hosted PostgreSQL database (for example, Render PostgreSQL, Neon, or Supabase); the local `.local-pg` database is not available to Render. The Blueprint generates `JWT_SECRET` and `ADMIN_PASSWORD`. After deployment, verify the service at `/health`.

The service automatically allows its Render origin for same-origin UI requests. Set `CORS_ORIGIN` in Render only when additional web origins need API access. `OPENAI_API_KEY` is optional; without it, Genie uses the deterministic local mode.

For an existing Render service configured manually instead of through the Blueprint, use the repository root as the root directory, set the build command to `npm ci && npm run build`, and the start command to `npm run start:render`. Add a hosted `DATABASE_URL` before deploying; the service URL alone does not provide a database.

For a separate Vercel frontend, set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_MCP_URL` to the public Render service URL.
