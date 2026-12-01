# FoodApp Codebase Audit & Remediation Checklist

This document captures all missing items, architectural gaps, security hardening needs, OpenAPI contract refinements, and frontend completeness tasks identified across `@foodapp/backend`, `@foodapp/frontend`, `@foodapp/db`, and the monorepo root so they can be resolved systematically one by one.

---

## 1. Formatting & Linting Enforcement (`biome.json` & `eslint.config.mjs`)

- [x] **Enforce 1 Blank Line Before Declarations (`eslint.config.mjs`)**
  - **Resolved:** Added root `eslint.config.mjs` with `@stylistic/padding-line-between-statements` and `@stylistic/lines-between-class-members` chained ahead of `biome check --write .` in `pnpm fixed` and `pnpm lint`.

- [x] **Tighten Type & Style Guardrails in `biome.json`**
  - **Resolved:** Enabled `"useImportType": "error"` in `biome.json` and cleaned up type-only imports across the monorepo.

- [ ] **Resolve Excessive Cognitive Complexity Warnings (`noExcessiveCognitiveComplexity`)**
  - **Issue:** `noExcessiveCognitiveComplexity` is set to `"warn"` in `biome.json`, and dense multi-branch methods will trigger warnings:
    - `OrderController.streamOrderEvents` (`apps/backend/src/orders/services/order-controller.ts`)
    - `DiscoverUkDishesHandler.collectBranchDishes` (`apps/backend/src/catalog/application/queries.ts`)
    - `AssignStaffBranchAccessHandler.execute` (`apps/backend/src/iam/application/role-commands.ts`)
  - **Fix:** Extract helper methods so each function stays clean and focused on a single responsibility.

---

## 2. Backend Security & Production Readiness Gaps (`apps/backend`)

- [ ] **Implement HMAC Webhook Signature Verification (`SimulatedUkCourierAdapter` & `deliveryWebhookRoutes`)**
  - **Issue:** `OrderController.handleDeliveryWebhook` reads `x-webhook-signature` and passes it to `SimulatedUkCourierAdapter.parseWebhook`, but `_headers` is ignored and no HMAC signature verification is performed. Any unauthenticated caller can `POST` to `/api/webhooks/delivery/:provider` and transition an order to `COMPLETED` or `CANCELLED`.
  - **Fix:** Implement HMAC-SHA256 signature verification against a provider webhook secret in `SimulatedUkCourierAdapter.parseWebhook` and reject invalid or missing signatures with `401`/`403`.

- [ ] **Enforce Production Secret Assertion (`PosTokenService`)**
  - **Issue:** `apps/backend/src/iam/infrastructure/pos-token-service.ts` falls back to `'dev_pos_secret_change_in_prod'` if `BETTER_AUTH_SECRET` is unset, without failing fast in production.
  - **Fix:** Throw a startup error when `process.env.NODE_ENV === 'production'` and `BETTER_AUTH_SECRET` is missing or uses the default placeholder.

- [ ] **Replace Hardcoded Customer & Dropoff Details in 3PL Courier Dispatch**
  - **Issue:** `TransitionOrderStatusHandler.dispatchExternalCourierIfNeeded` (`apps/backend/src/orders/application/pos-order-commands.ts`) hardcodes `'Customer Verified Address, UK'`, `'Storefront Customer'`, and `'+447700900001'` instead of loading the customer's actual delivery address, name, and phone number.
  - **Fix:** Persist or look up the customer's active delivery address and profile phone/name on the order and pass real values to `deliveryProvider.createDeliveryJob(...)`.

- [ ] **Enforce Authorization Directly Inside `GetOrderEventsSinceHandler`**
  - **Issue:** `OrderController.streamOrderEvents` checks `GetOrderById` before opening the SSE stream, but `GetOrderEventsSinceHandler` (`apps/backend/src/orders/application/queries.ts`) itself does not verify customer or branch ownership if invoked directly via `queryBus.ask('GetOrderEventsSince', ...)`.
  - **Fix:** Inject `AuthorizationPolicy` and `RequestContext` into `GetOrderEventsSinceHandler` and validate access to the target order's `customerId` or `branchId`.

- [ ] **Fix Truncated/Placeholder URLs in `.env` Files and Seeds**
  - **Issue:**
    - `apps/backend/.env`, `apps/backend/.env.example`, and `apps/frontend/.env` contain truncated `http:` values instead of full URLs (`http://localhost:3000` / `http://localhost:5173`).
    - `packages/db/seeds/07_support_tickets.sql` has a bare `https://foodapp.co.uk` placeholder attachment URL.
  - **Fix:** Restore full local development URLs in `.env` and `.env.example` files and use a valid sample asset path in `07_support_tickets.sql`.

---

## 3. OpenAPI Contract & Schema Gaps (`apps/backend` & `apps/frontend`)

- [x] **Remove Redundant Root `openapi.json`**
  - **Resolved:** Deleted duplicate root `openapi.json` so `apps/frontend/contracts/open-api.json` serves as the single source of truth.

- [ ] **Fix Generator Log Typo in `apps/frontend/scripts/generate-api.ts`**
  - **Issue:** Line 245 of `apps/frontend/scripts/generate-api.ts` logs `contracts/openapi.json` (missing hyphen) instead of `contracts/open-api.json`.
  - **Fix:** Update the console log string to match `contracts/open-api.json`.

- [ ] **Replace Untyped `z.record(z.string(), z.unknown())` Responses with Concrete Zod Schemas**
  - **Issue:** Many `200`/`201` responses across `billing-schemas.ts`, `brand-schemas.ts`, `catalog-schemas.ts`, `iam-schemas.ts`, and `order-schemas.ts` use `z.record(z.string(), z.unknown())`. This forces `apps/frontend/src/api/schema.generated.ts` to type `res.data` as `Record<string, unknown>`, requiring unsafe `as unknown as ...` casts across frontend routes (`$brandHandle.tsx`, `$brandHandle.$city.$branch.tsx`, `account.loyalty.tsx`, `customer-shell.tsx`).
  - **Fix:** Define explicit `.openapi(...)` response schemas for every route and regenerate frontend API types.

- [ ] **Register `GET /api/orders/{id}/stream` via `routes.openapi(...)`**
  - **Issue:** In `apps/backend/src/orders/services/order-routes.ts`, `GET /:id/stream` is registered with `routes.get(...)` instead of `routes.openapi(...)`, omitting the SSE endpoint from `contracts/open-api.json` and generated types.
  - **Fix:** Define `streamOrderEventsRoute` with `createRoute(...)` and register it with `routes.openapi(...)`.

---

## 4. Frontend Completeness & Offline Resilience Gaps (`apps/frontend`)

- [ ] **Verify/Complete Storefront Root, Admin, and POS Route Implementations**
  - **Issue:** `routeTree.gen.ts` declares `/`, `/search-restaurants`, `/register-brand`, `/orders/$orderId`, `/admin/_authenticated/*`, and `/pos/_authenticated/*` (`register`, `orders`, `kds`, `kiosk`, `catalog`, `branches`, `team`, `billing`, `support`), while `apps/frontend/src/App.tsx` still contains the starter template counter (`Ready for FoodApp PWA`).
  - **Fix:** Remove unused `App.tsx` starter boilerplate if superseded by TanStack Router (`main.tsx` -> `routeTree.gen.ts`) and verify all route modules are complete.

- [ ] **Trigger Guest-to-Customer Preference Sync on Login (`account.login.tsx`)**
  - **Issue:** `customerPreferencesStore.syncGuestOnLogin()` and `POST /api/customer/sync-guest` are implemented, but `apps/frontend/src/routes/account.login.tsx` never calls `customerPreferencesStore.syncGuestOnLogin()` after `authStore.setSession(...)`.
  - **Fix:** Call `await customerPreferencesStore.syncGuestOnLogin()` inside `loginMutation.onSuccess` in `account.login.tsx`.

- [ ] **Merge Guest Basket with Server Redis Cart on Login**
  - **Issue:** When a guest adds items to `customerBasketStore` and logs in via `/account/login`, the local basket is not merged with the customer's server-side Redis cart (`mergeWithExisting: true` on `PUT /api/orders/cart/{branchId}`).
  - **Fix:** If `customerBasketStore.getSnapshot()` has items (`branchId` and `lines.length > 0`) upon login, call `PUT /api/orders/cart/{branchId}` with `mergeWithExisting: true` and refresh the local basket state.

- [ ] **Add Loyalty Points Redemption & Promo Feedback in `GlobalBasketButton`**
  - **Issue:** `CheckoutOrderBody` supports `loyaltyPointsToRedeem` and `loyaltyWalletScope`, and `GlobalBasketButton` (`apps/frontend/src/components/storefront/customer-shell.tsx`) has a promo code input, but there is no UI control to redeem available loyalty points or display applied promo savings.
  - **Fix:** Fetch `/api/loyalty/me` when signed in as a customer, allow toggling/entering points to redeem, pass `loyaltyPointsToRedeem` to `/api/orders/checkout`, and display promo/loyalty discount lines in the basket summary.

- [ ] **Wrap Account Pages in `<CustomerShell>` for Consistent Navigation**
  - **Issue:** `apps/frontend/src/routes/account.orders.tsx` and `apps/frontend/src/routes/account.loyalty.tsx` render bare `<main>` containers instead of `<CustomerShell>`, hiding the header, location picker, and global basket drawer on those routes.
  - **Fix:** Wrap both `CustomerOrdersPage` and `CustomerLoyaltyPage` in `<CustomerShell>`.
