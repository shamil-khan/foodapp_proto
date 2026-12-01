# FoodApp (`fapp`)

An **offline-first Point of Sale (POS) and Storefront Food Ordering platform** built from a single modular monorepo to run seamlessly across **Web (PWA)**, **Android**, and **iOS**, architected for multi-region expansion via pluggable territorial tax and compliance strategies.

---

## Platform Overview

- **Multi-Format Hospitality & Kitchen Support:** Enables commercial restaurant branches, online-only cloud/dark kitchens, and residential home kitchens to onboard and manage dine-in, takeaway, public collection drop points, and platform delivery channels.
- **Unified Storefront & POS Experience:** Delivers a UK location-aware customer ordering app (cross-brand dish feed, zero-dialog branch-locked search, and real-time SSE tracking) alongside a terminal-locked cashier register, Kitchen Display System (KDS), and self-order kiosk capable of operating offline and syncing automatically when connectivity returns.
- **Zero-Trust Access & Financial Integrity:** Enforces strict separation between customers, branch staff, and platform specialists, backed by double-entry accounting ledgers, merchant payout netting, and multi-scope loyalty rewards.

---

## Technical Architecture & Workspace Layout

- **Monorepo & Tooling:** `pnpm` workspaces, **Turborepo**, and **Biome v2** with strict TypeScript (`"strict": true`, `"verbatimModuleSyntax": true`, `"erasableSyntaxOnly": true`).
- **Backend (`apps/backend` — `@foodapp/backend`):** Hono + OpenAPI 3.1 (`@hono/zod-openapi`, Scalar `/api/reference`), Domain-Driven Design (DDD), CQRS, Event Sourcing (`PgEventStore` + Mementos), Saga orchestration (`PgSagaRepository`), `UnitOfWork` / `ReadRepository`, `decimal.js` double-entry ledgers, and zero-trust four-actor PBAC across 7 isolated bounded contexts (`iam`, `support`, `brand`, `catalog`, `orders`, `billing`, `loyalty`).
- **Database (`packages/db` — `@foodapp/db`):** PostgreSQL 18 migrations, automated schema introspection (`schema.generated.ts`), typed SQL builders, and Redis 8 caching.
- **Frontend (`apps/frontend` — `@foodapp/frontend`):** Vite 8 + React 19 + Tailwind CSS v4 + accessible `react-aria-components` UI (`aria-luma`), TanStack Router SPA, offline-first TanStack Query, IndexedDB offline persistence, typed `openapi-fetch` client, Web PWA (`vite-plugin-pwa`), and Capacitor v8 native Android/iOS shells (`com.foodapp.pos`).

```text
foodapp_proto/
├── apps/
│   ├── backend/          # @foodapp/backend — Hono DDD/ES/CQRS API server
│   └── frontend/         # @foodapp/frontend — React 19 PWA & Capacitor mobile app
├── packages/
│   └── db/               # @foodapp/db — PostgreSQL 18 migrations, seeds & typed SQL builders
├── docs/
│   ├── README.md         # Master ADR log & full-stack engineering workflow
│   ├── protocol.md       # Unified AI execution protocol & ADR template
│   ├── be-protocol.md    # Backend AI agent protocol
│   ├── fe-protocol.md    # Frontend AI agent protocol
│   ├── uprotocol.md      # Unified single-file full-stack protocol
│   └── adr/              # Architecture Decision Records
├── biome.json            # Shared Biome v2 lint & format rules
├── compose.yaml          # Local PostgreSQL 18 & Redis 8 containers
└── turbo.json            # Turborepo task & environment pipeline
```

---

## Prerequisites & Quick Start

- **Node.js** `>= 22.13`
- **pnpm** `12.16.1`
- **Podman** (or Docker) for PostgreSQL 18 and Redis 8

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Start PostgreSQL 18 & Redis 8, run migrations, codegen, and seeds
pn db:reset

# 3. Start backend and frontend development servers
pnpm --filter @foodapp/backend dev
pnpm --filter frontend dev
```

---

## Documentation Index

- **[Backend Architecture & Reference](./apps/backend/README.md)** — Functional overview, 7 bounded contexts, risk mitigations, domain flows, deferred crons, and test commands.
- **[Frontend PWA & Mobile Guide](./apps/frontend/README.md)** — Multi-actor storefront, offline POS/KDS/Kiosk UI, IndexedDB sync, Capacitor Android/iOS builds, and OpenAPI client codegen.
- **[Architecture Decision Records & Protocols](./docs/README.md)** — Master ADR log, task history, and AI agent execution protocols.
