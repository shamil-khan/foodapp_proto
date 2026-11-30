# ADR-017: Multi-Actor Frontend Operations UI (`@foodapp/frontend`)

- **Status:** Implemented & Verified
- **Feature Slug:** `multi-actor-frontend-operations-ui`

---

## 1. Problem Statement & Architectural Goal

- **Business & Technical Problem:**
  1. `@foodapp/backend` exposes end-to-end domain workflows across all 7 bounded contexts (`iam`, `brand`, `catalog`, `orders`, `billing`, `loyalty`, `support`) and all 4 actor identities (`ANONYMOUS`, `CUSTOMER`, `POS_STAFF`, `PLATFORM_STAFF`), including UK VAT/promo pricing, Redis customer carts, idempotent checkout, SSE order streams, offline POS batch sync, 18 granular tenant PBAC permissions, double-entry billing, multi-scope loyalty, and time-bound JIT support tickets (`X-Support-Ticket-Id`).
  2. The existing workspace app `apps/frontend` (`@foodapp/frontend`) currently points to obsolete routes (`/api/restaurants`, `/api/ledger/*`) and lacks UI coverage for storefront ordering, offline POS queuing, KDS lifecycle transitions, brand-provisioned staff & PBAC role management, B2B settlement, and Platform Admin + JIT Support workflows.
  3. Several administrative and customer list views (`GET /api/admin/brands`, `GET /api/pos/brands/branches`, `GET /api/pos/staff`, `GET /api/pos/catalog/categories`, `GET /api/orders/me`) plus streamlined prototype authentication endpoints (`POST /api/auth/customer/phone-login`, `POST /api/pos/staff`, `POST /api/admin/auth/login`) are needed so the greenfield prototype operates smoothly without manual UUID copy-pasting or unverified `better-auth` SMS setup friction.
- **Architectural Goal:** Refactor `apps/frontend` (`@foodapp/frontend`) in-place—strictly adhering to its Vite 8, React 19, TypeScript (`erasableSyntaxOnly` + `verbatimModuleSyntax`), TanStack Router/Query, Tailwind v4, `react-aria-components` `shadcn/ui` (`aria-luma`), Biome v2, PWA, and Capacitor v8 (`com.foodapp.pos`) conventions—backed by lightweight read-only queries and prototype auth endpoints in `@foodapp/backend`, delivered across **5 compile-first implementation chunks**.

---

## 2. Architectural Decisions (Q&A)

### Q1. Target Application, Backend Read-Model Scope & Offline Storage Strategy

- **Considered Options:**
  - _Option A (Selected):_ **Refactor Existing `apps/frontend` In-Place + Add Essential Backend Read-List Endpoints + Layered Offline Storage (`appStorage` + IndexedDB Adapter)** — Keep `@foodapp/frontend` (`apps/frontend`) with its existing Vite 8, React 19, TanStack Router/Query, `aria-luma` (`react-aria-components`), PWA Workbox, and Capacitor (`com.foodapp.pos`) setup; add 5 read-only list endpoints (`GET /api/admin/brands`, `GET /api/pos/brands/branches`, `GET /api/pos/staff`, `GET /api/pos/catalog/categories`, `GET /api/orders/me`) in `@foodapp/backend`; regenerate OpenAPI types (`pnpm --filter frontend api:generate`) paired with a typed DTO adapter (`src/api/contracts.ts`); use `appStorage` (`@capacitor/preferences` / `localStorage`) for small auth/guest-cart/terminal-lock state and an Adapter-wrapped IndexedDB store (`src/lib/offline-db.ts` with `Capacitor.isNativePlatform()` hook) for offline POS queues and cached branch menus. — **Pros:** Eliminates every manual UUID copy-paste in Brand/Platform/Customer UIs; preserves Capacitor iOS/Android & PWA config; prevents `localStorage` bottlenecks on offline POS queues. | **Cons:** Adds 5 read-only query handlers in `@foodapp/backend` before regenerating OpenAPI types.
  - _Option B:_ Refactor `apps/frontend` + Add Essential Backend Read-List Endpoints + `appStorage` Only (`Preferences` / `localStorage`). — **Pros:** Uses only existing `src/lib/storage.ts`. | **Cons:** Less scalable than IndexedDB for larger offline POS queues and menu snapshots.
  - _Option C:_ Refactor `apps/frontend` In-Place with Zero Backend Edits First (relying on local recent-ID history + manual UUID fields). — **Pros:** Pure frontend PR first. | **Cons:** Clunky operator UX in prototype demos.
  - _Option D:_ Scaffold a Brand-New `apps/web` App + Add Backend Read-List Endpoints. — **Pros:** Clean directory slate. | **Cons:** Discards working Capacitor native projects, PWA config, and `aria-luma` components.
- **Selected Implementation:** **Option A**.

### Q2. Authentication & Provisioning Model Across Actors (Prototype-Optimized, Zero SMS Overhead)

- **Considered Options:**
  - _Option A (Selected):_ **Customer Mobile OTP/Quick-Login + Brand Owner (Email + Mobile + Password) + Brand-Provisioned Staff (Username + Password) + Platform-Provisioned Credential Login**
    - **Customer (`/login` & Inline Checkout Sheet):** Mobile number only (`POST /api/auth/customer/phone-login` in `NODE_ENV !== 'production'`, issuing a real `CUSTOMER` Bearer token and persisting `phoneNumber` with `phoneVerified: false`, ready for real SMS OTP swap on the same screen in production). Zero email or password required for customers.
    - **Brand Owner / Home Kitchen (`/register-brand` -> `/pos/login`):** Single-step signup capturing `{ brandName, brandHandle, ownerName, ownerEmail, ownerPhone, ownerPassword, kitchenType, ... }` (`phoneVerified: false`), logging into `/pos/login`.
    - **Brand / POS Staff (`/pos/login` + `/pos/team`):** Brand Owner/Manager provisions staff via `POST /api/pos/staff` (`{ name, username, password, branchId, roleId }`—no personal email or mobile required); staff log in via `{ brandHandle, identifier (username or owner email), password }`. No PIN facility for now.
    - **Platform Staff (`/platform/login`):** Strictly platform-provisioned internal `PLATFORM_ADMIN` accounts (no public self-signup) logging in via `{ identifier, password }` using a clean, tested session/JWT endpoint (bypassing unverified `better-auth` admin routes).
    - **Session & Headers (`api-client.ts`):** Persist `{ token, actorSource, assignedBranches, activeSupportTicket }` in `appStorage` (using `as const` union objects, never `enum`), prefix every request with `import.meta.env.VITE_API_URL`, inject `Authorization: Bearer <token>` and optional `X-Support-Ticket-Id`, and hydrate live PBAC rights from `GET /api/me` on boot.
      — **Pros:** Completely eliminates unverified `better-auth` debugging and fake SMS service overhead during prototype testing; captures `ownerPhone` and customer `phoneNumber` in production-shaped DB columns; keeps cashier/kitchen/platform agent onboarding free of personal email/phone requirements; works identically on Web PWA and Capacitor iOS/Android. | **Cons:** Requires wiring real SMS OTP verification before production go-live.
  - _Option B:_ Fix `better-auth` + Add Dev Magic OTP `000000` for Both Customer & Brand Owner Now. — **Pros:** OTP UI step exists from day 1. | **Cons:** Delays UI delivery to debug `better-auth` and adds extra OTP clicks to every prototype test run.
- **Selected Implementation:** **Option A**.

### Q3. Customer Storefront Routes (`/$brand/$city/$branch` + Query Params), Client-Only Guest Cart & Checkout Flow

- **Considered Options:**
  - _Option 1 (Selected):_ **Clean Root Slug Routes (`/$brand`, `/$brand/$city/$branch?tag=&q=&item=&cart=`) + Zero `branchId` in URLs + Client-Only Guest Cart Until Login + Inline Mobile Login Sheet at `/checkout?fulfillment=&promo=` + Server Cart Sync After Login + `GET /api/orders/me` + Bearer SSE**
    - **URLs vs. JSON Boundary:** Human-readable slugs in paths (`/$brand`, `/$brand/$city/$branch`) and typed TanStack Router search params (`?tag=&q=&item=&cart=`, `/checkout?fulfillment=&promo=`, `/account/orders?status=`), with **zero `branchId` UUIDs in URLs**; internal UUIDs (`branchId`, `menuItemId`, `modifierOptionId`) live strictly in JSON payloads and client state after resolving `GET /api/brands/{brand}/{city}/{branch}`. Static top-level routes (`login`, `pos`, `platform`, `register-brand`, `checkout`, `orders`, `account`) take priority over `$brand`.
    - **Client-Only Guest Cart -> Post-Login Redis Sync:** Guests browse and add items strictly in local `appStorage` (`cartStore`) with **zero server cart calls** until authenticated. Clicking "Checkout" navigates to `/checkout?fulfillment=`; if anonymous, an inline mobile-login `Sheet` authenticates the customer (`POST /api/auth/customer/phone-login`) without leaving `/checkout`, immediately pushes/merges the local basket to Redis (`PUT /api/orders/cart/{branchId}` with `mergeWithExisting: true`), clears local guest cart storage, fetches `POST /api/orders/preview` + `GET /api/loyalty/me`, and submits `POST /api/orders/checkout` with `crypto.randomUUID()` `Idempotency-Key`.
    - **Tracking & Account:** `/orders/$orderId` (`GET /api/orders/{id}` + `fetch` SSE stream on `${VITE_API_URL}/api/orders/{id}/stream` with `Authorization: Bearer` and `Last-Event-ID`) + customer cancel (`PATCH /api/orders/{id}/status`), `/account/orders?status=` (`GET /api/orders/me`), and `/account/loyalty` (`GET /api/loyalty/me`).
      — **Pros:** Clean `/$brand/$city/$branch` URLs with query params; zero server cart calls while browsing as guest; zero `branchId` UUIDs in customer URLs; smooth inline checkout login; real-time SSE updates on Web and Capacitor. | **Cons:** Requires a lightweight `fetch` `ReadableStream` SSE parser (`src/lib/sse-client.ts`).
  - _Option 2:_ Clean `/checkout?fulfillment=&promo=` with dedicated `/login?returnTo=` page redirect instead of inline mobile login modal. — **Pros:** Single customer login UI route. | **Cons:** Full page redirect interruption between basket and checkout.
  - _Option 3:_ Skip Redis cart sync at checkout and send inline `lines` directly to checkout. — **Pros:** Fewer cart calls. | **Cons:** Requires modifying backend `POST /api/orders/checkout` which reads Redis `cart:{customerId}:{branchId}`.
  - _Option 4:_ Slug-nested checkout `/$brand/$city/$branch/checkout?fulfillment=&promo=`. — **Pros:** Branch slugs preserved in checkout URL. | **Cons:** Longer checkout URL than `/checkout?fulfillment=&promo=`.
- **Selected Implementation:** **Option 1**.

### Q4. POS Operations, Offline Batch Sync & Role-Adaptive Home Page

- **Considered Options:**
  - _Option A (Selected):_ **Permission-Adaptive `/pos` Landing + Station-Locked KDS/Kiosk + IndexedDB Offline POS Queue (`POST /api/pos/orders/sync`)**
    - **URL vs. JSON Boundary:** Clean POS URLs (`/pos`, `/pos/register`, `/pos/orders`, `/pos/kds`, `/pos/kiosk`) with zero `branchId` in the path; active `branchId` is held in the signed POS JWT + `actor-context` (switched via header dropdown `GET /api/pos/brands/branches` -> `POST /api/pos/auth/switch-branch`), while JSON payloads use UUIDs (`branchId`, `menuItemId`, `clientOrderId`).
    - **Role- & Station-Adaptive `/pos` Home:** Station-locked logins (`KDS` -> `/pos/kds`, `KIOSK` -> `/pos/kiosk`) boot directly into that station; otherwise `/pos` resolves dynamically from `GET /api/me` `actor.permissions`:
      - _Brand Owner / Multi-Branch Admin (`ledger:read` or `pricing:policy:manage`):_ **Brand Overview** (branch grid from `GET /api/pos/brands/branches` with 1-click status toggle, B2B payable/receivable summary, and pending branch price overrides).
      - _Branch Manager / Shift Lead (`branch:status:manage` + `orders:read`):_ **Branch Cockpit** (live branch `OPEN` / `BUSY_PAUSED` status toggle with 1-hour lock timer, active order queue, and quick POS/KDS launchers).
      - _Cashier / Kitchen Operator (`orders:place` / `orders:read` only):_ Redirect directly to **POS Register** (`/pos/register`) or **KDS Board** (`/pos/kds`) with admin/finance navigation hidden.
    - **Offline POS Command Queue (IndexedDB Adapter):** Queue offline orders with client-generated `crypto.randomUUID()` `clientOrderId` and offline receipt numbers in IndexedDB (`src/lib/offline-db.ts` with `Capacitor.isNativePlatform()` hook), include an in-app **Offline Simulator** toggle in the POS header, and flush deduplicated batches (max 50) to `POST /api/pos/orders/sync`.
    - **Optimistic Concurrency (`409` Strategy):** Send `expectedRowVersion` on `PATCH /api/orders/:id/status` across `/pos/orders` and `/pos/kds`, prompting a live order reload if another terminal updated the ticket first.
      — **Pros:** Adapts automatically to all 18 PBAC permissions; provides genuine offline-first POS resilience with easy in-browser testing; adheres strictly to `AI_CONTEXT.md` IndexedDB + `crypto.randomUUID()` rules. | **Cons:** Requires managing IndexedDB queue state and `409` conflict refresh prompts.
  - _Option B:_ Static `/pos/register` Landing for All Staff Roles + Online-Only Orders (Defer Offline Sync). — **Pros:** Simpler initial POS state machine. | **Cons:** Poor UX for Brand Owners and Branch Managers, and leaves `POST /api/pos/orders/sync` untested.
  - _Option C:_ Permission-Adaptive `/pos` Landing + `appStorage` (`Preferences` / `localStorage`) Queue Instead of IndexedDB. — **Pros:** Reuses `src/lib/storage.ts`. | **Cons:** Deviates from Q1's layered offline storage decision.
  - _Option D:_ Option A + Auto-Flush on Network Reconnect. — **Pros:** Hands-free queue recovery. | **Cons:** Higher reconnect subscription complexity.
- **Selected Implementation:** **Option A**.

### Q5. Seller Onboarding, Permission-Gated Brand Management & Platform JIT Support UX

- **Considered Options:**
  - _Option A (Selected):_ **Public `/register-brand` Wizard + Server-Backed Permission-Gated Brand Tabs (`/pos/{branches,catalog,team,billing,support}`) + Sticky JIT Support Mode Banner in `/platform`**
    - **Seller Onboarding (`/register-brand`):** Multi-step onboarding wizard calling `POST /api/brands/register` (capturing `{ brandName, brandHandle, ownerName, ownerEmail, ownerPhone, ownerPassword, kitchenType, ... }`, with Home Kitchen, Cloud Kitchen, and Multi-Branch Enterprise presets).
    - **Permission-Gated Brand Management (`/pos/*`):**
      - `/pos/branches` — Server-backed branch list (`GET /api/pos/brands/branches`), branch creation (`POST /api/pos/brands/branches`), `OPEN`/`BUSY_PAUSED`/`CLOSED`/`HOLIDAY` toggle (with 1-hour lock timer), settings, and Home Kitchen whitelist approval (`POST /api/pos/brands/branches/:branchId/whitelist/:customerId`).
      - `/pos/catalog` — Server-backed categories (`GET /api/pos/catalog/categories`) & branch menu (`GET /api/catalog/branches/{branchId}/menu`), item creation (`POST /api/pos/catalog/items`), `PricingPolicy` editor (`PUT /api/pos/catalog/pricing-policy`), branch price override proposer, and pending override reviewer.
      - `/pos/team` — Dynamic `GET /api/pos/roles/rights` permission matrix, custom role CRUD (`/api/pos/roles`), brand-provisioned staff creation (`POST /api/pos/staff` with `{ name, username, password, branchId, roleId }`—no personal email/phone required), and staff branch + direct `ALLOW`/`DENY` rule editor (`PATCH /api/pos/staff/:staffId/branch-access`).
      - `/pos/billing` — Double-entry ledger summary (`GET /api/billing/restaurant`), order refund modal, and merchant settlement trigger (`POST /api/billing/merchants/:restaurantId/settle`).
      - `/pos/support` — Brand JIT support ticket creation, listing, and revocation (`POST/GET/PATCH /api/pos/support-tickets`).
    - **Platform Admin Shell (`/platform/*` — `PLATFORM_STAFF` Only):**
      - `/platform` & `/platform/brands` — Server-backed active & suspended tenant directory (`GET /api/admin/brands`), brand provisioning (`POST /api/admin/brands`), and tenant status toggle (`PATCH /api/admin/brands/:restaurantId/status`).
      - `/platform/support` + **Sticky JIT Support Mode Banner** — Activate an approved ticket (`X-Support-Ticket-Id` header injected in `api-client.ts`) with live countdown timer and scope badge (`platform:support:branch-status`, `platform:support:catalog-menu`, `platform:support:billing-settle`, `platform:support:loyalty`) to execute scoped brand support operations.
      - `/platform/loyalty` — Platform-wide loyalty rules (`PATCH /api/loyalty/governance`) and ledger audit/clawback (`POST /api/loyalty/entries/:entryId/audit`).
        — **Pros:** Uses Q1's server-backed read endpoints so there are zero UUID copy-paste workarounds; exercises 100% of Brand, Catalog, PBAC, Billing, Loyalty, and JIT Support flows. | **Cons:** Covers all 7 bounded contexts across 5 implementation chunks.
  - _Option B:_ Raw API Workbench Runner for Platform Admin & JIT Support + Option A for Seller Onboarding & Brand Management. — **Pros:** Slightly faster Platform Admin build. | **Cons:** Fragmented operator UX.
  - _Option C:_ Defer Platform Admin & JIT Support Screens to a Follow-Up ADR. — **Pros:** Smaller initial scope. | **Cons:** Leaves Platform tenant suspension, loyalty audit, and `X-Support-Ticket-Id` JIT support unverified in UI.
- **Selected Implementation:** **Option A**.

---

## 3. Proposed Implementation Blueprint & Agent Handover (Chunked Plan)

> **Two-Phase Protocol Switch:**
> - **Phase 1 — Database & Backend (`packages/db` + `apps/backend`, Batches 1–2):** Execute strictly under `agent-protocol.md` (DDD/CQRS, strict bounded-context isolation in `container.ts`, SQL migration + seed update + `pn db:reset` + `db:codegen`, `pn fixed`, `tsc --noEmit`, and Vitest smoke/unit tests).
> - **Phase 2 — Frontend (`apps/frontend`, Batches 3–13):** Execute strictly under `AI_CONTEXT.md` after Phase 1 passes (`pnpm --filter frontend api:generate`, `onPress` instead of `onClick`, `Tabs` `id`, `as const` instead of `enum`, `import type`, `@/logger` `logger.warning`, `VITE_API_URL`, `Capacitor.isNativePlatform()`, safe-area insets, `pnpm --filter frontend fixed && pnpm --filter frontend build`).
> - **Universal Chat Rules:** Output the Scaffold-First Gate (ASCII directory tree + single `mkdir -p` / `touch` command, never `rm`) before any batch, prefix every code block with `// FILE: <path> [full]` or `// FILE: <path> [modified]`, split files > 100 lines into sequential `≤ 100`-line chunks (`Part 1 of N`), and emit max 5 files per batch.

- **Bounded Contexts & Apps Impacted:**
  - Database & Backend (`packages/db` & `apps/backend` — Phase 1): Migration `014_staff_username_and_owner_phone.sql` + `seeds/04_pbac_roles_staff.sql` + `generated/schema.generated.ts`, `AppUserTokenService` JWT verification in `iam`, read-only list queries (`GET /api/admin/brands`, `GET /api/pos/brands/branches`, `GET /api/pos/staff`, `GET /api/pos/catalog/categories`, `GET /api/orders/me`), and prototype auth/staff endpoints (`POST /api/auth/customer/phone-login`, `POST /api/pos/staff`, `POST /api/admin/auth/login`, `ownerPhone` on `POST /api/brands/register`, and `username` login on `POST /api/pos/auth/login`).
  - Frontend (`apps/frontend` — Phase 2): Multi-actor UI across Customer Storefront (`/$brand/$city/$branch` + query params), POS/KDS/Offline IndexedDB queue, Brand Management, and Platform Admin + JIT Support.
- **Proposed Packages:** `None — all required dependencies across packages/db, apps/backend, and apps/frontend are already installed.`

---

### Phase 1 — Database & Backend (`agent-protocol.md` Context, Batches 1–2)

- **Batch 1 (5 files — DB Migration/Seed & IAM Prototype Auth/Staff Endpoints):**
  - `packages/db/migrations/014_staff_username_and_owner_phone.sql` `[add]` & `packages/db/seeds/04_pbac_roles_staff.sql` `[modify]` — Drop `NOT NULL` on `RestaurantStaff.email`, add `username` (partial unique index `uq_staff_restaurant_username_active` per restaurant), `phoneNumber`, `phoneVerified`, and backfill `username` on seeded staff (`zara`, `john`, `leo`, `sam`, `mia`, `ella`, `tom`, `max`, `ben`, `amy`). Run `pn db:reset` & `pnpm --filter @foodapp/db db:bundle` to regenerate `packages/db/generated/schema.generated.ts` and `migrations.bundle.sql` / `seed.bundle.sql`.
  - `apps/backend/src/iam/infrastructure/pos-token-service.ts` & `src/iam/services/auth-middleware.ts` `[modify]` — Add `AppUserTokenService` (`CUSTOMER` / `PLATFORM_STAFF` JWT signing & verification) in `initDiScope` ahead of `better-auth` session fallback.
  - `apps/backend/src/iam/application/pos-login-command.ts`, `src/iam/application/queries.ts`, & `src/iam/application/brand-onboarding-handlers.ts` `[modify]` — Support `identifier` (`username` or `email`) alongside backwards-compatible `email` on `LoginPosStaffHandler` (keeping `Password123!` & seeded `$2b$` hashes working in non-prod), synthesize fallback email `${username}@${brandHandle}.staff.local` in `GetCurrentActorHandler` when `staff.email` is null, add `LoginCustomerPhoneHandler`, `LoginPlatformAdminHandler` (supporting seeded `john@example.com` / `tom@example.com` in non-prod), `CreatePosStaffHandler`, `ListPosStaffHandler`, and persist `ownerPhone` in `BrandIamOnboardingHandler`.
  - `apps/backend/src/iam/services/iam-controller.ts`, `iam-routes.ts`, & `iam-schemas.ts` `[modify]` — Wire `POST /api/auth/customer/phone-login`, `POST /api/admin/auth/login`, `GET /api/pos/staff` (`staff:manage`), and `POST /api/pos/staff` (`staff:manage`, `{ name, username, password, branchId, roleId }`).

- **Batch 2 (5 files — Brand, Catalog & Orders Read Queries, DI Wiring & Vitest Smoke/Unit Tests):**
  - `apps/backend/src/brand/application/brand-commands.ts`, `queries.ts`, `services/brand-controller.ts`, `brand-routes.ts`, & `brand-schemas.ts` `[modify]` — Accept `ownerPhone` in `POST /api/brands/register`; add `GET /api/admin/brands` (`platform:restaurants:manage`) and `GET /api/pos/brands/branches`.
  - `apps/backend/src/catalog/application/queries.ts`, `services/catalog-controller.ts`, `catalog-routes.ts`, & `catalog-schemas.ts` `[modify]` — Add `GET /api/pos/catalog/categories` (scoped to active restaurant).
  - `apps/backend/src/orders/application/queries.ts`, `services/order-controller.ts`, `order-routes.ts`, & `order-schemas.ts` `[modify]` — Add `GET /api/orders/me` (authenticated `CUSTOMER` order history).
  - `apps/backend/src/container.ts` `[modify]` — Register new handlers strictly within their respective `iamModule`, `brandModule`, `catalogModule`, and `ordersModule` `DI_TOKENS` (zero cross-context coupling).
  - `apps/backend/tests/smoke/prototype-auth-read-models.smoke.test.ts` `[add]` — Smoke tests covering customer mobile login, platform admin login, username POS login, staff creation/listing, admin brand listing, branch/category listing, and `GET /api/orders/me`.
  - **Phase 1 Verification Gate:** Run `pn db:reset && pn fixed && pnpm --filter @foodapp/backend exec tsc --noEmit && pnpm --filter @foodapp/backend test` before switching to Phase 2.

### Phase 2 — Frontend (`AI_CONTEXT.md` Context, Batches 3–13)

- **Batch 3 (5 files — OpenAPI Regen, Typed Contracts, Multi-Actor Auth & IndexedDB Core):**
  - Run `pnpm --filter frontend api:generate` against the verified Phase 1 backend to regenerate `apps/frontend/contracts/open-api.json` and `src/api/*.generated.ts`.
  - `apps/frontend/src/api/contracts.ts` `[add]` — Typed DTOs for OpenAPI `Record<string, unknown>` endpoints.
  - `apps/frontend/src/lib/auth-store.ts` & `src/lib/api-client.ts` `[modify]` — Multi-actor session store (`as const` unions, no `enum`), `VITE_API_URL` prefix, `Authorization: Bearer`, `X-Support-Ticket-Id`, and `Idempotency-Key` headers.
  - `apps/frontend/src/lib/actor-context.tsx` & `src/lib/offline-db.ts` `[add]` — `GET /api/me` `ActorProvider` and IndexedDB storage adapter (`Capacitor.isNativePlatform()` guard).
  - `apps/frontend/src/routes/__root.tsx` `[modify]` — Wrap app in `ActorProvider` with safe-area insets (`pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`); manually delete `restaurants.$restaurantId.tsx`.

- **Batch 4 (5 files — Client-Only Guest Cart Store, SSE Client & Storefront Controls):**
  - `apps/frontend/src/lib/cart-store.ts` `[add]` — Client-only guest basket (`appStorage`) merged to Redis (`PUT /api/orders/cart/{branchId}`) only after mobile login.
  - `apps/frontend/src/lib/sse-client.ts` `[add]` — `fetch` `ReadableStream` SSE client (`VITE_API_URL` + `Authorization: Bearer` + `Last-Event-ID`).
  - `apps/frontend/src/components/storefront/menu-item-card.tsx`, `modifier-picker-dialog.tsx`, & `basket-sheet.tsx` `[add]` — `aria-luma` dish cards, modifier modal, and slide-over `Sheet` basket.

- **Batch 5 (5 files — Brand/Branch Pages & Mobile-Only Customer Login):**
  - `apps/frontend/src/components/storefront/inline-phone-login-sheet.tsx` `[add]` — Inline mobile login `Sheet` for checkout.
  - `apps/frontend/src/routes/index.tsx` `[modify]` — Public brand directory & search (`GET /api/brands`).
  - `apps/frontend/src/routes/login.tsx` `[add]` — Mobile-number-only customer login (`POST /api/auth/customer/phone-login`).
  - `apps/frontend/src/routes/$brand.tsx` & `src/routes/$brand.$city.$branch.tsx` `[add]` — Single/multi-branch storefront & branch menu (`?tag=&q=&item=&cart=`, zero `branchId` in URL, Home Kitchen privacy notice).

- **Batch 6 (4 files — Checkout, SSE Order Tracker & Customer Account):**
  - `apps/frontend/src/routes/checkout.tsx` `[add]` — `/checkout?fulfillment=&promo=` (zero `branchId` in URL), inline mobile login, post-login Redis cart sync, `POST /api/orders/preview`, loyalty toggle, and `POST /api/orders/checkout`.
  - `apps/frontend/src/routes/orders.$orderId.tsx` `[add]` — Real-time SSE order tracker & cancellation.
  - `apps/frontend/src/routes/account.orders.tsx` `[add]` & `src/routes/account.loyalty.tsx` `[modify]` — Order history (`GET /api/orders/me`) & loyalty wallet (`GET /api/loyalty/me`).

- **Batch 7 (5 files — Offline POS Queue & POS Dashboard Controls):**
  - `apps/frontend/src/lib/offline-pos-queue.ts` `[add]` — IndexedDB offline order queue (`crypto.randomUUID()` `clientOrderId`) & deduplicated batch sync (`POST /api/pos/orders/sync`).
  - `apps/frontend/src/components/pos/branch-switcher.tsx` & `offline-sync-bar.tsx` `[add]` — Live branch switcher (`GET /api/pos/brands/branches` -> `POST /api/pos/auth/switch-branch`) and Offline Simulator toggle + sync badge.
  - `apps/frontend/src/components/pos/brand-overview-home.tsx` & `branch-cockpit-home.tsx` `[add]` — Multi-branch Brand Overview & single-branch Manager Cockpit views.

- **Batch 8 (4 files — POS Login, Shell, Role-Adaptive Home & Register):**
  - `apps/frontend/src/routes/pos/login.tsx` `[modify]` — `brandHandle` + `identifier` (`username` or owner email) + `password` + station lock (`POS` / `KDS` / `KIOSK`).
  - `apps/frontend/src/routes/pos/_authenticated.tsx` & `_authenticated/index.tsx` `[modify]` — PBAC-filtered sidebar/nav and role- & station-adaptive `/pos` landing.
  - `apps/frontend/src/routes/pos/_authenticated/register.tsx` `[modify]` — Branch menu order entry with online/offline submission.

- **Batch 9 (3 files — Active Orders, KDS Board & Self-Service Kiosk):**
  - `apps/frontend/src/routes/pos/_authenticated/orders.tsx` `[modify]` — Active orders (`GET /api/pos/orders`), `expectedRowVersion` + `409` conflict reload, and bill settlement (`POST /api/pos/orders/:id/settle`).
  - `apps/frontend/src/routes/pos/_authenticated/kds.tsx` & `kiosk.tsx` `[modify]` — KDS station routing (`KITCHEN_SCREEN`, `BAR_PRINTER`, `PASTRY_STATION`) and customer self-order kiosk.

- **Batch 10 (5 files — Brand Registration, Branches & Catalog Governance):**
  - `apps/frontend/src/routes/register-brand.tsx` `[add]` — Owner signup (`brandName`, `brandHandle`, `ownerName`, `ownerEmail`, `ownerPhone`, `ownerPassword`, Home/Cloud/Enterprise presets).
  - `apps/frontend/src/components/brand/branch-status-card.tsx` & `pricing-policy-form.tsx` `[add]` — Branch status + 1-hour lock timer & `PricingPolicy` editor.
  - `apps/frontend/src/routes/pos/_authenticated/branches.tsx` & `catalog.tsx` `[add]` — Branch creation/whitelisting (`GET/POST /api/pos/brands/branches`) & catalog/pricing/override approvals (`GET /api/pos/catalog/categories`).

- **Batch 11 (4 files — PBAC Team/Roles, GBP Billing & Brand JIT Support):**
  - `apps/frontend/src/components/brand/pbac-rights-matrix.tsx` `[add]` — Dynamic `GET /api/pos/roles/rights` permission matrix.
  - `apps/frontend/src/routes/pos/_authenticated/team.tsx` `[add]` — Custom roles (`/api/pos/roles`), brand-provisioned staff creation (`POST /api/pos/staff` with `{ name, username, password, branchId, roleId }`), staff list (`GET /api/pos/staff`), and `ALLOW`/`DENY` branch rules.
  - `apps/frontend/src/routes/pos/_authenticated/billing.tsx` & `support.tsx` `[add]` — Double-entry GBP ledger (`GET /api/billing/restaurant`), refunds, merchant settlement, and JIT support ticket approval/revocation (manually remove obsolete `menu.tsx` & `ledger.tsx`).

- **Batch 12 (4 files — Platform Auth, Sticky JIT Support Banner & Overview):**
  - `apps/frontend/src/components/platform/jit-support-banner.tsx` `[add]` — Sticky `X-Support-Ticket-Id` header banner with live countdown timer & scope badge (`platform:support:catalog-override`, `platform:support:branch-override`, etc.).
  - `apps/frontend/src/routes/platform/login.tsx`, `platform/_authenticated.tsx`, & `platform/_authenticated/index.tsx` `[add]` — `PLATFORM_ADMIN` login (`POST /api/admin/auth/login`), zero-trust layout, and platform overview.

- **Batch 13 (3 files — Tenant Directory, Scoped JIT Support & Loyalty Governance):**
  - `apps/frontend/src/routes/platform/_authenticated/brands.tsx` `[add]` — Tenant list (`GET /api/admin/brands`), provisioning (`POST /api/admin/brands`), and active/suspended toggle (`PATCH /api/admin/brands/:restaurantId/status`).
  - `apps/frontend/src/routes/platform/_authenticated/support.tsx` & `loyalty.tsx` `[add]` — Scoped JIT support execution and platform loyalty governance/audit (`PATCH /api/loyalty/governance`, `POST /api/loyalty/entries/:entryId/audit`).
