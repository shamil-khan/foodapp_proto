# FoodApp (`fapp`) — Architecture Decision Records & Engineering Index

> **Platform Vision:** Multi-tenant Restaurant POS & Storefront platform built with Domain-Driven Design (DDD), CQRS, Event Sourcing, and microservice-ready bounded contexts—architected for **multi-region expansion** via pluggable territorial tax/VAT and compliance strategies.

---

## 1. Platform Inception & Evolution

- **Core Foundation (`ADR-001` – `ADR-002`):** Established the `pnpm` + Turborepo monorepo, PostgreSQL 18 + Redis 8 infrastructure, bounded contexts (`identity`, `catalog`, `ordering`, `ledger`), Event Sourcing (`PgEventStore` + Mementos), CQRS, Saga orchestration (`OrderSettlementSaga`), double-entry accounting, Zod v4 runtime validation, OpenAPI 3.1 (`/api/doc`, `/api/reference`), and `.env`-driven CORS.
- **Subdomain Tenancy & Modular DI (`ADR-003` – `ADR-007`):** Introduced dynamic PBAC roles/rights (`StaffRole` + `StaffRolePermission`) with live Redis cache invalidation, modular `DI_TOKENS` container composition, and flattened bounded-context directories directly under `apps/backend/src/`.
- **Multi-Branch Brands, Home/Cloud Kitchens & Branch PBAC (`ADR-008` – `ADR-010`):** Evolved `"Restaurant"` into Brand + `"RestaurantBranch"` (`RESTAURANT_BRANCH`, `HOME_KITCHEN`, `CLOUD_KITCHEN`), added home-kitchen address privacy & drop points, 1-hour Redis `BUSY_PAUSED` status locks, `"PricingPolicy"` workflows, ingredient hashtags, declarative PBAC registries with per-branch `StaffBranchAssignment`, and automated Vitest smoke tests.
- **Context Decomposition, Unit of Work, Coverage & Zero-Trust Four-Actor PBAC (`ADR-011` – `ADR-016`):** Isolated `iam`, `support`, `brand`, `catalog`, `orders`, `billing`, and `loyalty` bounded contexts with Saga-only cross-context orchestration, encapsulated `pg` behind `UnitOfWork` and `DbReader`, enforced Vitest V8 coverage gates (`80%` lines/functions/statements, `60%` branches), and eliminated `ALL_PERMISSIONS` / `SYSTEM` bypasses in favor of strict `ANONYMOUS` / `CUSTOMER` / `POS_STAFF` / `PLATFORM_STAFF` isolation.
- **Initial Frontend SPA & Offline POS Shell (`FE-001`):** Established React 19, Vite 8, Tailwind CSS v4, React Aria `aria-luma` UI, TanStack Router SPA with POS Terminal Lock, offline-first TanStack Query, `openapi-fetch` codegen, Web PWA, and Capacitor v8 mobile shells.

---

## 2. Core Tech Stack Overview

### Backend & Data (`@foodapp/backend`, `@foodapp/db`)

- **Runtime & HTTP:** Node.js, Hono, `@hono/node-server`, TypeScript
- **OpenAPI & Validation:** `@hono/zod-openapi`, `@scalar/hono-api-reference`, Zod v4
- **DI, Auth & Observability:** `@inferdi/inferdi`, `@inferdi/hono`, `better-auth`, HS256 POS shift JWTs, `@logtape/logtape`
- **Data & Caching:** PostgreSQL 18 (`@foodapp/db` typed query builders, `UnitOfWork`, `DbReader`), Redis 8
- **Tooling & Testing:** `pnpm` workspaces, Turborepo, Biome (`pn fixed`), Podman Compose, Vitest (`test:smoke`, `test:coverage`)

### Frontend & Mobile (`@foodapp/frontend`)

- **Bundler, Core & Routing:** Vite 8 (`rolldown`), React 19, TypeScript (`erasableSyntaxOnly`, `verbatimModuleSyntax`), `@tanstack/react-router`, `@tanstack/react-query`, `openapi-fetch`
- **Styling & Accessible UI:** Tailwind CSS v4, `shadcn/ui` (`aria-luma`) on `react-aria-components`, `lucide-react`, `@fontsource-variable/inter`
- **PWA, Native & Observability:** `vite-plugin-pwa`, Workbox (`registerType: 'prompt'`), Capacitor v8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, `@capacitor/preferences`), `@logtape/logtape`

## _(See `package.json`, `apps/backend/package.json`, `apps/frontend/package.json`, `apps/backend/src/container.ts`, and `/api/reference` for exact package versions, DI lifetimes, and live OpenAPI contracts.)_

## 3. Foundational Single-Stack ADRs

### 3.1 Backend (`@foodapp/backend` & `@foodapp/db`)

| ADR     | Title & Document                                                                                                                                                     | Status                     | Summary                                                                                                                                                                                                                                    |
| :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **001** | [Core DDD, Event Sourcing, CQRS & Double-Entry Ledger Baseline](./adr/001-ARCHITECTURE.md)                                                                           | **Implemented**            | Historical architectural foundation                                                                                                                                                                                                        |
| **002** | [OpenAPI 3.1, Zod v4 Validation, CORS & Static Exporter](./adr/002-openapi-validation-cors.md)                                                                       | **Implemented**            | Runtime contracts & `/api/reference`                                                                                                                                                                                                       |
| **003** | [Subdomain Multi-Tenancy & Dynamic Roles/Rights (PBAC)](./adr/003-multi-tenant-rbac-rights-summary.md)                                                               | **Superseded**             | Superseded by `008` brand/branch routing & per-branch PBAC                                                                                                                                                                                 |
| **004** | [Modular Per-Context DI Composition in `src/container.ts`](./adr/004-modular-di-containers-summary.md)                                                               | **Implemented & Verified** | Centralized `DI_TOKENS` & `defineBoundedContext` container modules                                                                                                                                                                         |
| **005** | [Decouple OrderSettlementSaga from Ledger Infrastructure](./adr/005-decouple-order-settlement-saga.md)                                                               | **Superseded**             | Resolved by `011` (`orders-billing-loyalty-architecture.md`) via strict bounded-context isolation                                                                                                                                          |
| **006** | [Enforce HTTP Route-Level Permission Guards in `order-routes.ts`](./adr/006-ordering-route-auth-middleware.md)                                                       | **Superseded**             | Resolved by `012` across all bounded contexts                                                                                                                                                                                              |
| **007** | [Flatten Business Unit Directory Hierarchy (`src/contexts/` -> `src/`)](./adr/007-flatten-business-unit-directory-hierarchy.md)                                      | **Implemented & Verified** | Relocated bounded contexts directly under `src/`                                                                                                                                                                                           |
| **008** | [Multi-Branch Restaurants, Home/Cloud Kitchens, Pricing Policies & Per-Branch PBAC](./adr/008-multi-branch-restaurants.md)                                           | **Implemented & Verified** | Brand -> Branch hierarchy, home/cloud kitchens, privacy redaction, 1h `BUSY_PAUSED` lock, `PricingPolicy`, & per-branch PBAC                                                                                                               |
| **009** | [Fix Backend TypeScript Build Errors & Enforce Strict Compilation](./adr/009-fix-backend-typescript-build-errors.md)                                                 | **Implemented & Verified** | Resolved TS7 `erasableSyntaxOnly` & `@inferdi/inferdi` v6.1.1 errors across `@foodapp/db` and `@foodapp/backend`                                                                                                                           |
| **010** | [Automated API Smoke & Integration Testing Suite](./adr/010-automated-api-smoke-testing.md)                                                                          | **Implemented & Verified** | Automated Vitest HTTP smoke & integration suites                                                                                                                                                                                           |
| **011** | [Multi-Channel Orders, Double-Entry Billing & Multi-Scope Loyalty Architecture](./adr/orders-billing-loyalty-architecture.md)                                        | **Implemented & Verified** | Isolated `orders`, `billing`, and `loyalty` contexts, `decimal.js` double-entry GBP/VAT ledgers, named state machines, & offline POS sync                                                                                                  |
| **012** | [Unified IAM Policy Engine, Brand-Authorized JIT Support Tickets & HTTP Route Guards](./adr/iam-policy-engine-jit-support-route-guards.md)                           | **Implemented & Verified** | Fail-fast HTTP permission guards across all contexts, `ALLOW`/`DENY` policy overrides, & brand-approved `X-Support-Ticket-Id` workflows                                                                                                    |
| **013** | [Decompose Catalog into Isolated `brand` and `catalog` Bounded Contexts with Saga Orchestration](./adr/brand-catalog-decomposition.md)                               | **Implemented & Verified** | Extracts `brand` tenancy/privacy from `catalog` menus/pricing, enforces zero cross-context SQL writes via `BrandOnboardingSaga` & `BranchCatalogSyncSaga`, & exposes `/api/brands`, `/api/catalog`, and `/api/pos/{brands,catalog}` routes |
| **014** | [Explicit `UnitOfWork`, Read-Only `DbReader` / Generic `ReadRepository` & Microservice-Ready Saga Transaction Boundaries](./adr/014-unit-of-work-read-repository.md) | **Implemented & Verified** | Encapsulates `pg` (`Pool`/`PoolClient`/`.rows`) behind `DbReader` & `UnitOfWork`, adds generic `ReadRepository`, enforces tight local ACID transactions with post-commit event publishing, & documents final production audit/scalability  |
| **015** | [Vitest V8 Code Coverage & Pragmatic Quality Gate (`@foodapp/backend`)](./adr/vitest-v8-code-coverage.md)                                                            | **Implemented & Verified** | Configures native Node V8 coverage (`@vitest/coverage-v8`) with `80%` lines/functions/statements & `60%` branches thresholds across `unit` + `integration` + `smoke` runs (`test:coverage`) plus fast report-only `test:coverage:unit`     |
| **016** | [Zero-Trust Four-Actor PBAC & Elimination of `ALL_PERMISSIONS` / `SYSTEM` Bypasses](./adr/zero-trust-four-actor-pbac.md)                                             | **Implemented & Verified** | Removes `ALL_PERMISSIONS` and `SYSTEM` bypasses, enforces strict `ANONYMOUS` / `CUSTOMER` / `POS_STAFF` / `PLATFORM_STAFF` isolation, & executes async domain event handlers inside isolated per-event `ScopedFactory` scopes              |
### 3.2 Frontend (`@foodapp/frontend`)

| ADR        | Title & Document                                                                                                           | Status                              | Summary                                                                                                                               |
| :--------- | :------------------------------------------------------------------------------------------------------------------------- | :---------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| **001-fe** | [TanStack Router SPA, OpenAPI 3.1 Codegen, `openapi-fetch` & POS Terminal Lock](./adr/001-router-openapi-terminal-lock.md) | **Legacy / Needs API Re-alignment** | Initial TanStack Router SPA, offline-first Query, `openapi-fetch`, & Terminal Lock (predates `011`–`016` multi-branch & 4-actor APIs) |

---

## 4. Unified Platform ADRs (`017+` — Backend, Frontend & Full-Stack)

| ADR         | Title & Document                                                                                                                                  | Packages                                               | Status                     | Summary                                                                                                                                                                      |
| :---------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **017**     | [Multi-Actor Frontend Operations UI](./adr/017-multi-actor-frontend-operations-ui.md)                                                             | `@foodapp/frontend`, `@foodapp/backend`, `@foodapp/db` | **Implemented & Verified** | Multi-actor React 19 / Capacitor storefront, offline IndexedDB POS/KDS queue, PBAC brand management, platform JIT support UI, & prototype auth/read-model endpoints          |
| **018**     | [UK Location-Aware Cross-Brand Dish Feed, Branch-Locked Search & Responsive Customer Shell](./adr/018-uk-location-aware-cross-brand-dish-feed.md) | `@foodapp/frontend`, `@foodapp/backend`, `@foodapp/db` | **Implemented & Verified** | Paginated UK cross-brand dish discovery, zero-dialog branch-locked search, IndexedDB + server-synced addresses/searches/favorites, standard placeholders, & responsive shell |
| **Planned** | Multi-Region & Territorial Expansion                                                                                                              | `@foodapp/backend`, `@foodapp/db`, `@foodapp/frontend` | **Planned**                | Initially launched with baseline VAT rules; future ADR for multi-region territorial tax/VAT & compliance                                                                     |

---

## 5. AI Execution Protocols

- **[`protocol.md`](./protocol.md)** — Canonical entry point, shared 5-step execution workflow, unified `<feature-slug>.md` ADR template, and stack router.
- **[`be-protocol.md`](./be-protocol.md)** — Backend stack conventions (`@foodapp/backend` & `@foodapp/db`).
- **[`fe-protocol.md`](./fe-protocol.md)** — Frontend & mobile stack conventions (`@foodapp/frontend`).
- **[`uprotocol.md`](./uprotocol.md)** — Self-contained unified full-stack protocol with automatic stack detection.
