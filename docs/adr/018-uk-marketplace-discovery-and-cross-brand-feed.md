# ADR-018: UK Location-Aware Cross-Brand Dish Feed, Branch-Locked Search & Responsive Customer Shell

- **Status:** Implemented & Verified

## 1. Problem Statement & Architectural Goal

- **Business & Technical Problem:**
  1. The current customer storefront landing page (`/`) renders an unpaginated directory of all registered brands and leaves customers unable to select menu items or open the basket drawer cleanly on `/$brandHandle/$city/$branch` (due to React Aria `<SheetTrigger>` wiring without a direct `<Dialog>` wrapper and `isAvailable` field mismatch on compiled menu items).
  2. As the platform grows to hundreds or thousands of UK restaurants, cloud kitchens, and home kitchens, dumping all brands on `/` does not scale and prevents customers from discovering dishes directly by tag (`#pizza`, `#burger`, `#halal`, `#home-kitchen`) within their UK city, county, or outward postcode sector.
  3. Customers need zero-modal-dialog basket protection (1 order = 1 brand + 1 branch, enforced by auto-narrowing search to the active basket's branch with guided fallback when an item is unavailable there), local-first IndexedDB persistence for guest location/searches/favorites across refreshes, server-synced delivery addresses, saved searches, and favorites for logged-in users (supporting cross-device roaming and cross-city ordering such as a London user ordering for Manchester), dish/brand visuals backed by 10 platform-provided standard placeholder images, and a responsive mobile navigation sidebar vs. tablet/desktop top bar—strictly scoped to the **Customer Storefront** (leaving POS `/pos/*` and Platform Admin `/admin/*` untouched).
- **Architectural Goal:** Deliver a UK location-aware, `skip`/`take` infinite-scroll cross-brand dish discovery feed on `/`, fix customer item selection and basket checkout without any modal dialogs, add server-synced customer delivery addresses, saved searches (capped at 25/user), and favorites + lightweight `skip`/`take` discovery/geo endpoints + nullable dish/brand image URLs in `@foodapp/backend`, and upgrade the customer navigation shell to a mobile slide-over sidebar / tablet-desktop top bar.

---

## 2. Architectural Decisions (Q&A)

### Q1. Cross-Brand Basket & Zero-Dialog Branch-Locked Search Narrowing

- **Considered Options (up to 5: Option A – Option E):**
  - _Option A:_ Single-branch active basket with a blocking confirmation modal dialog when switching branches. — **Pros:** Simple state reset. | **Cons:** Violates zero-dialog UX rule and interrupts shopping flow.
  - _Option B:_ Multi-vendor split basket combining multiple brands into one checkout. — **Pros:** Single checkout for multiple kitchens. | **Cons:** Requires multi-order parent checkout saga and split delivery/loyalty logic.
  - _Option C:_ Per-branch saved baskets drawer with manual branch switcher. — **Pros:** Preserves multiple draft baskets. | **Cons:** Extra drawer switching complexity.
  - _Option D (Selected — User-Proposed Branch-Locked Search Narrowing with Smart Fallback):_ Enforce **1 order = 1 brand + 1 branch** with **zero modal dialogs**. Before adding an item, `/` searches across all online-serving branches in the active UK location. Adding the first item automatically locks the dish feed and search bar to that branch (`activeBranchId`), displaying a removable active-branch filter pill (`Searching in [Brand — Branch] [×]`). If a subsequent search (e.g., `"burger"`) yields `0` matches inside the locked branch, render a non-blocking **inline guidance banner** offering two one-tap actions: (1) _"Clear [Branch A] basket & search 'burger' across all nearby kitchens"_, or (2) _"Switch to [Nearby Branch B] which serves 'burger'"_ (automatically replacing the basket and switching `activeBranchId`).

- **User Commentary & Trade-Off Evaluation:**
  - **Industry Standard:** Major UK food marketplaces (Deliveroo, Uber Eats, Just Eat) strictly isolate baskets to one merchant branch per order to keep delivery dispatch, prep SLAs, and VAT receipts atomic, while modern mobile UX guidelines (Apple HIG / Material 3) favor inline contextual banners over blocking modal dialogs mid-browse.
  - **Server Workload:** Low — branch-locking narrows DB scans to a single branch (`WHERE branch_id = $1`), triggering a fallback query (`take=3`) only when `0` items match inside the locked branch.
  - **Performance & Scalability:** High (`< 30 ms` query time on `20–150` branch items); eliminates multi-vendor distributed checkout sagas.
  - **Availability & Edge Cases:** Single-branch checkout isolates operational outages to one branch; keep the `[× Clear Branch Filter]` pill sticky so customers never feel trapped in a branch filter.
- **Selected Implementation:** `customerBasketStore` (`src/lib/customer-basket-store.ts`, backed by `appStorage` + post-login Redis sync `PUT /api/orders/cart/{branchId}`) holding `{ branchId, brandHandle, brandName, branchName, cityKey, branchKey, lines }`, paired with inline branch-lock pill and empty-state fallback guidance on `/`.

### Q2. Location Resolution Priority, Persistence & Traveller Search/Favorites Storage

- **Considered Options (up to 5: Option A – Option E):**
  - _Option A (Selected — Upgraded from Option B):_ **Local-First IndexedDB for Guests + Optimistic Server Sync After Login for Delivery Addresses, Saved Searches (Capped at 25/User) & Favorites**.
    - **Location Resolution Priority:** `1. Active Delivery Address (logged-in) / User-Chosen Location (IndexedDB)` -> `2. Device GPS (navigator.geolocation / Capacitor Geolocation)` -> `3. IP Geolocation Fallback (GET /api/geo/ip)`. Once `USER_CHOSEN` or `SAVED_ADDRESS` is set, GPS never silently overwrites it on reload (enabling London-to-Manchester ordering).
    - **Guest Mode (Strictly Client IndexedDB `foodapp-customer-db`):** Persists `activeLocation`, `recentSearches` (`items`, UK `locations`, and `#tags` like `#home-kitchen`, capped at 25), and `favorites` (`items`, `brands`) across page refreshes and offline reloads with **zero unauthenticated server writes**.
    - **Authenticated Mode (Server-Synced + IndexedDB Read-Through Cache):** Upon mobile login, executes a one-shot `POST /api/customers/me/sync-guest` merge and syncs across all devices (mobile app + web):
      1. **Saved Delivery Addresses (`CustomerAddress`):** Named UK delivery locations (`"Home"`, `"Mum's House — Manchester"`) via `GET/POST/DELETE /api/customers/me/addresses`.
      2. **Saved Searches (`CustomerSavedSearch`):** Upserted on explicit search submit/selection (never per keystroke) and capped at **25 rows per user** via `GET/POST/DELETE /api/customers/me/searches`.
      3. **Favorites (`CustomerFavorite`):** Favorite dishes (`ITEM`) and favorite restaurants/home kitchens (`BRAND`) via `GET/POST/DELETE /api/customers/me/favorites`, paired with 1-tap past order reorder from `GET /api/orders/me`.
  - _Option B:_ Local-first IndexedDB for guest location, searches & favorites + server-synced delivery addresses only. — **Pros:** Smaller Phase 1 migration. | **Cons:** Searches and favorites do not roam across mobile and web devices.
  - _Option C (Rejected):_ Server-side anonymous guest sessions merged on login. — **Pros:** Unified backend path. | **Cons:** Bot/crawler DB bloat and added search latency.

- **User Commentary & Trade-Off Evaluation:**
  - **Industry Standard:** Client-side storage for unauthenticated visitors + one-shot client-to-server merge on login + optimistic IndexedDB-first reads/writes for logged-in accounts (Deliveroo, Uber Eats, DoorDash).
  - **Server Workload:** Low & bounded (+15–20% implementation scope; zero unauthenticated DB writes; searches upsert only on submit and cap at 25 rows/user; favorites average `5–50` primary-key indexed rows/user).
  - **Performance, Scalability & Availability:** Instant (`< 5 ms`) IndexedDB read-through latency, zero crawler/bot DB churn, and 100% cross-device & offline availability.
- **Selected Implementation:** IndexedDB `foodapp-customer-db` (`src/lib/idb-customer-store.ts`) + `CustomerAddress`, `CustomerSavedSearch`, and `CustomerFavorite` tables/endpoints in `@foodapp/backend`.

### Q3. Cross-Brand Discovery Feed (`skip`/`take` Infinite Scroll), Brand Search & Responsive Navigation

- **Considered Options (up to 5: Option A – Option E):**
  - _Option A (Selected):_ **Unified Top Search Bar + `skip`/`take` Infinite-Scroll Dish Feed + Explicit Restaurant-Only Search Link in Responsive Sidebar/Topbar**.
    - **Main Landing (`/`):** Paginated cross-brand dish & tag feed (`GET /api/catalog/discovery/items?city=&county=&postcode=&q=&tag=&branchId=&skip=0&take=20`) using TanStack `useInfiniteQuery` + `IntersectionObserver` sentinel (plus accessible _"Load More"_ button). **Never dumps all registered brands on `/`** (full brand directory remains restricted to Platform Admin `/admin`).
    - **Unified Search vs. Explicit Restaurant Search:** Typing in the top search bar searches dishes, `#tags`, and matching restaurants (`GET /api/brands?search=...&onlineOnly=true&skip=0&take=6` when `q.length >= 2`). In addition, the customer navigation includes an explicit **"Search Restaurants"** link (`/search-restaurants`) that searches **restaurant/brand names only** using `skip`/`take` + `search` (starting empty until typed).
    - **Adaptive Responsive Navigation (Customer Storefront Only):** Renders a **slide-over Navigation Sidebar** (`<Sheet side="left">`) on mobile/compact screens (`< md` / `< 768px`) and a clean **Top Navigation Bar** on tablet/desktop (`>= md`) with the standard **"Register Brand"** button on the right side.
  - _Option B:_ Two-tab switcher (`Dishes` vs. `Restaurants`) directly inside `/`. — **Pros:** Separates views. | **Cons:** Avoided per mobile UX preference against top/bottom tabs for search switching.
  - _Option C:_ Dish-only search with no restaurant search view. — **Pros:** One endpoint. | **Cons:** Harder to jump directly to a known brand hub.

- **User Commentary & Trade-Off Evaluation:**
  - **Industry Standard:** Offset/limit (`skip`/`take`) or cursor pagination on discovery feeds with `search`-gated brand lookup to protect payload size and prevent directory scraping.
  - **Server Workload & Performance:** Controlled via `take <= 50` (default `20`), composite indexes on `(serves_online, operational_status, city_key, county)`, and `< 80 ms` first-paint JSON responses (~8–12 KB per page).
  - **Scalability, Availability & Security:** Scales cleanly across local UK city/postcode slices (`50–2,000` dishes/city); includes accessible _"Load More"_ fallback; gates brand search behind `search.trim().length >= 2` to block automated full-directory scraping.
- **Selected Implementation:** `CustomerShell` layout component (`src/components/storefront/customer-shell.tsx`), infinite-scroll dish feed on `/`, and `skip`/`take` brand search view.

### Q4. Minimal-Effort UK Location Picker (`County -> City / Outward Postcode`, Deferring Map Tile Storage)

- **Considered Options (up to 5: Option A – Option E):**
  - _Option A (Selected):_ **Curated Local UK `County -> City / Outward Postcode` Dataset + Client GPS Nearest-City Match + `GET /api/geo/ip` Header Fallback** (deferring `leaflet` interactive map pin picker & tile storage to a future ADR; `Proposed Packages: None`).
    - Bundles a lightweight static UK Regions/Counties/Cities/Postcode-Sector lookup (`src/lib/uk-locations.ts`), resolves GPS coordinates locally on the client without external geocoding calls, and falls back to `GET /api/geo/ip` (reading reverse-proxy headers or defaulting to `London, Greater London`).
    - Branches store `county` and `servesOnline` (configured during `/register-brand` and `/pos/branches`); discovery endpoints return only `servesOnline = true` and `operationalStatus = 'OPEN'` branches.
    - Exposes a clean `LocationAdapter` interface (`{ label, city, county, postcodeSector, lat?, lng?, source }`) ready for a future `leaflet` pin-drop picker ADR.
  - _Option B:_ External `api.postcodes.io` + third-party IP geolocation API on every lookup. — **Pros:** Full 1.7M postcode lookup. | **Cons:** Adds `150–600 ms` latency, third-party rate limits, and offline failure points.
  - _Option C:_ Plain free-text city/postcode input only. — **Pros:** Zero lookup data. | **Cons:** Typos (`"Machester"`) silently fail.

- **User Commentary & Trade-Off Evaluation:**
  - **Industry Standard:** UK platforms anchor discovery on Outward Postcode Sectors (`SW1A`, `M1`, `BS1`) and UK Counties/Cities, resolving `Client Saved -> Device GPS -> Edge/CDN IP Header` locally before street-level geocoding.
  - **Server Workload, Performance & Scalability:** Zero DB queries on `GET /api/geo/ip` (header-only fallback, called once per new visitor); `< 2 ms` client resolution; edge-cacheable static UK dataset with zero external rate limits or per-request billing.
  - **Availability & GDPR:** 99.99% offline/PWA parity; raw GPS coordinates stay on the customer's device rather than leaking to third-party geocoders during browsing.
- **Selected Implementation:** `src/lib/uk-locations.ts` + `GET /api/geo/ip` + `county` / `servesOnline` columns on `Branch`.

### Q5. Dish & Brand Visuals with 10 Platform-Provided Standard Placeholder Images

- **Considered Options (up to 5: Option A – Option E):**
  - _Option A (Selected):_ **Nullable `image_url` / `logo_url` String Columns + 10 Platform-Provided Standard Placeholder Assets** (`Proposed Packages: None`).
    - Add nullable `image_url TEXT` on `MenuItem` and `logo_url TEXT` on `Restaurant` in PostgreSQL, expose them in brand registration, catalog item create/update, discovery items, branch menus, and brand search responses.
    - Bundle **10 curated standard platform placeholder images** (`apps/frontend/public/placeholders/`: `dish-pizza.svg`, `dish-burger.svg`, `dish-curry.svg`, `dish-grill.svg`, `dish-pasta.svg`, `dish-chicken.svg`, `dish-dessert.svg`, `dish-drink.svg`, `dish-home-kitchen.svg`, `brand-default.svg`) selectable by merchants in POS/Brand Registration and automatically matched by dish `categoryName` / `#tag` (with branded monogram initials fallback for brands) whenever `imageUrl` / `logoUrl` is `null` or triggers `onError`.
  - _Option B:_ Direct binary file uploads via presigned S3/R2 URLs (`POST /api/media/presign`). — **Pros:** Native phone camera uploads. | **Cons:** Requires S3/R2 bucket infra, CORS, MIME/size validation, and CDN setup before local runs; deferred to a future Media Upload ADR.

- **User Commentary & Trade-Off Evaluation:**
  - **Industry Standard:** Separating metadata URL columns from binary object-storage ingestion lets marketplaces ship rich visual feeds immediately while retaining a zero-migration upgrade path to S3/R2 presigned URLs later.
  - **Server Workload, Performance & Availability:** Zero multipart upload parsing on Fastify; the 10 standard placeholders are precached by Workbox (`CacheFirst` image rule in `pwa.config.ts`), guaranteeing zero broken image icons even offline.
- **Selected Implementation:** `image_url` on `MenuItem`, `logo_url` on `Restaurant`, and 10 standard placeholder assets in `apps/frontend/public/placeholders/`.

---

## 3. Proposed Implementation Blueprint & Agent Handover (Advisory)

> _Note for Implementing Agent: The structure, packages, and file layout below reflect the designing architect's proposed blueprint and may differ based on your own codebase inspection and judgment. Any dependency changes still require explicit user approval._

- **Bounded Contexts & Frontend Modules Impacted:**
  - Bounded Contexts Modified: `brand`, `catalog`, `iam` (plus `packages/db` migration `015`)
  - Frontend Modules Modified (Customer Storefront Only): `storefront` (`/` discovery feed, `/$brandHandle/$city/$branch` basket fix, `/search-restaurants`, `/register-brand`) & `account` (`/account/login`, `/account/addresses`, `/account/favorites`)
- **Proposed Packages:** `None — all required dependencies across packages/db, apps/backend, and apps/frontend are already installed.`
- **Existing Knowledge-Base Files (Read-Only Context to Attach Before Coding):**
  - `packages/db/migrations/` (latest migration file) & `packages/db/seeds/seed.sql` — SQL naming, constraints, and seed conventions
  - `apps/backend/src/container.ts` & `apps/backend/src/app.ts` — Bounded context DI module wiring and route mounting
  - `apps/backend/src/brand/application/brand-commands.ts`, `queries.ts`, `services/brand-controller.ts`, `brand-routes.ts`, `brand-schemas.ts` — Existing brand/branch creation and listing contracts
  - `apps/backend/src/catalog/application/queries.ts`, `commands.ts`, `services/catalog-controller.ts`, `catalog-routes.ts`, `catalog-schemas.ts` — Existing catalog menu item and compiled snapshot queries
  - `apps/backend/src/iam/services/iam-controller.ts`, `iam-routes.ts`, `iam-schemas.ts` — Existing customer auth & profile routes
  - `apps/frontend/src/components/ui/sheet.tsx`, `apps/frontend/src/routes/index.tsx`, `apps/frontend/src/routes/$brandHandle.$city.$branch.tsx`, `apps/frontend/src/routes/register-brand.tsx`, `apps/frontend/src/routes/account.login.tsx` — Existing storefront UI and React Aria sheet/button primitives
- **Existing Files to Modify or Remove (Proposed):**
  - `packages/db/seeds/seed.sql` — Populate `county`, `serves_online`, `logo_url`, and `image_url` sample values on seeded UK branches/items
  - `apps/backend/src/brand/*` — Add `county`, `servesOnline`, `logoUrl` to registration/branch creation and `skip`, `take`, `city`, `county`, `postcode`, `onlineOnly` filters to `GET /api/brands`
  - `apps/backend/src/catalog/*` — Add `imageUrl` to catalog item create/update + compiled menu snapshot, and add `GET /api/catalog/discovery/items` (`skip`/`take` paginated UK dish + tag feed)
  - `apps/backend/src/iam/*` & `apps/backend/src/container.ts` — Add `GET /api/geo/ip`, `GET/POST/DELETE /api/customers/me/addresses`, `GET/POST/DELETE /api/customers/me/searches`, `GET/POST/DELETE /api/customers/me/favorites`, and `POST /api/customers/me/sync-guest`
  - `apps/frontend/src/routes/index.tsx`, `$brandHandle.$city.$branch.tsx`, `register-brand.tsx`, `account.login.tsx` — Replace brand directory with UK cross-brand dish feed, fix basket drawer & item selection, add `county`/`servesOnline`/`logoUrl` inputs, and trigger guest preference merge on login
- **Proposed New Files:**
  - `packages/db/migrations/015_branch_online_discovery_and_customer_preferences.sql` — Add `county`, `serves_online`, `logo_url`, `image_url`, plus `CustomerAddress`, `CustomerSavedSearch`, and `CustomerFavorite` tables
  - `apps/backend/src/iam/application/customer-preferences-handlers.ts` — Command/query handlers for UK IP fallback, customer addresses, searches (25-row cap), favorites, and guest sync
  - `apps/backend/tests/smoke/uk-discovery-and-preferences.smoke.test.ts` — Vitest smoke tests covering discovery pagination, UK location filters, `servesOnline`, image URLs, and customer preference sync
  - `apps/frontend/public/placeholders/*` (10 standard SVG placeholders) & `apps/frontend/src/lib/placeholders.ts` — 10 standard platform dish/brand placeholders and category/tag matcher
  - `apps/frontend/src/lib/uk-locations.ts`, `src/lib/idb-customer-store.ts`, `src/lib/customer-basket-store.ts` — UK County/City/Postcode lookup, IndexedDB store with post-login sync, and reactive single-branch basket store
  - `apps/frontend/src/components/storefront/customer-shell.tsx` & `location-picker-sheet.tsx` — Mobile slide-over sidebar / tablet-desktop top bar and UK location picker
  - `apps/frontend/src/routes/search-restaurants.tsx`, `account.addresses.tsx`, `account.favorites.tsx` — Restaurant-only `skip`/`take` search, saved UK delivery addresses, and synced favorites + 1-tap reorder
- **Handover Rationale & Compile-First Layer Plan (Why This Approach):**
  - **Architectural Rationale:** Keeping `brand`, `catalog`, and `iam` strictly isolated via their own DI modules and exposing clean `skip`/`take` read projections avoids cross-context coupling while giving the frontend fast, bounded UK discovery payloads and offline-first IndexedDB speed.
  - **Database & Seeds:** Add `county`, `serves_online`, `logo_url`, and `image_url` with composite discovery indexes, plus `CustomerAddress`, `CustomerSavedSearch` (enforcing `<= 25` rows per user), and `CustomerFavorite` tables; update `seed.sql` and run `pn db:reset`.
  - **Domain & Application:** Implement `GET /api/catalog/discovery/items` (`skip`/`take` + `city`/`county`/`postcode`/`q`/`tag`/`branchId`), `skip`/`take` + `onlineOnly` brand search, `GET /api/geo/ip`, and customer address/search/favorite handlers.
  - **Infrastructure, DI & HTTP:** Register handlers inside `catalogModule` and `iamModule` in `container.ts` (zero cross-context injection) and declare explicit Zod v4 schemas with literal HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`).
  - **Frontend (`aria-luma` & Offline-First):** Regenerate OpenAPI types, wire `CustomerShell` (mobile sidebar / desktop top bar), fix `<Sheet>` controlled state & item selection in `customerBasketStore`, implement branch-locked search narrowing with inline non-dialog fallback on `/`, and attach the 10 standard placeholder images.
  - **Verification:** Backend `pn db:reset && pn fixed && pnpm --filter @foodapp/backend exec tsc --noEmit && pnpm --filter @foodapp/backend test:smoke`; Frontend `pnpm --filter @foodapp/frontend api:generate:offline && pnpm --filter @foodapp/frontend fixed && pnpm --filter @foodapp/frontend build`.
