# 🍔 FoodApp Frontend (`@foodapp/frontend`)

An **offline-first Point of Sale (POS) and Storefront Food Ordering application** built from a single codebase to run seamlessly across **Web (PWA)**, **Android**, and **iOS**.

_(See `apps/frontend/package.json` for exact package dependencies and resolved versions.)_

---

## ✨ Implemented Capabilities

- **Monorepo Foundation:** Configured with **pnpm workspaces**, **Turborepo**, and **Biome v2** for fast builds, strict linting, and consistent formatting.
- **Modern Frontend & Accessible UI:** Set up **Vite 8**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **shadcn/ui (`aria-luma` style)** powered by **React Aria Components** and **Lucide Icons**.
- **File-Based SPA Routing & Terminal Lock:** Configured **TanStack Router** in static SPA mode supporting public storefront browsing alongside locked staff POS/KDS/Kiosk terminal sessions across shift changes and offline restarts.
- **Offline-First Data & Typed OpenAPI Client:** Integrated **TanStack Query** (`networkMode: 'offlineFirst'`) with **openapi-fetch**, auto-generated OpenAPI 3.1 TypeScript contracts (`src/api/*.generated.ts`), client-generated order UUIDs (`crypto.randomUUID()`), and cross-platform Bearer persistence (`@capacitor/preferences` on native + `localStorage` on Web).
- **Structured Logging:** Integrated **LogTape** (`@logtape/logtape`) with environment-aware log levels (`debug` in development, `warning` in production).
- **Customer Storefront & Account:** Brand/branch storefronts (`/$brandHandle/$city/$branch`), client-only guest basket with post-login Redis merge (`PUT /api/orders/cart/{branchId}`), mobile-only customer login, `fetch` SSE real-time order tracking, order history (`GET /api/orders/me`), and loyalty wallet.
- **Offline-First POS, KDS & Kiosk (`/pos/*`):** Permission-adaptive POS landing, IndexedDB offline order queue (`POST /api/pos/orders/sync`) with an in-app Offline Simulator, KDS station boards, and self-service Kiosk mode.
- **Brand Management (`/register-brand` & `/pos/*`):** Seller onboarding wizard, branch management (`OPEN`/`BUSY_PAUSED` 1-hour locks, Home Kitchen whitelisting), catalog & `PricingPolicy` governance, dynamic PBAC team/role matrix, double-entry ledger/settlements, and JIT support requests.
- **Platform Admin (`/admin/*`):** Tenant directory/suspension, sticky time-bound JIT support banner (`X-Support-Ticket-Id`), and loyalty governance/audit.
- **Cross-Brand Dish Feed & Zero-Dialog Search:** `skip`/`take` cross-brand dish discovery feed (`GET /api/catalog/discovery/items`), brand/restaurant directory search (`/search-restaurants`), single-branch basket locking with inline non-dialog fallback, and responsive mobile slide-over sidebar / desktop topbar (`CustomerShell`).
- **IndexedDB Sync & Placeholders:** Local-first IndexedDB store (`foodapp-customer-db`) for guest location, recent searches, and favorites with post-login server sync (`POST /api/customer/sync-guest`), plus SVG dish/brand placeholders precached via Workbox.
- **Offline-Ready Web PWA:**
  - Configured `vite-plugin-pwa` with automatic asset/icon generation (`@vite-pwa/assets-generator`) from `public/logo.svg`.
  - Implemented `CacheFirst` runtime caching for menu and food images so catalogs remain visible offline.
  - Built a custom `<PwaReloadPrompt />` component (`registerType: "prompt"`) so active POS checkouts are never interrupted by background reloads.
- **Cross-Platform Mobile Shells (Android & iOS):**
  - Integrated **Capacitor** (`com.foodapp.pos`) directly inside `apps/frontend` with generated `android/` and `ios/` projects.
  - Configured environment isolation (`CAPACITOR_BUILD=true`) so the PWA Service Worker runs on Web while remaining disabled inside native Capacitor WebViews.
- **Documentation & Maintenance Guides:** Added `MOBILE_AND_PWA.md` and `CAPACITOR_HEALTH_CHECK.md` for local/cloud testing and native build verification.

---

## 🛠️ Tech Stack

| Category                  | Technology                                                                                      | Purpose                                                                |
| :------------------------ | :---------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **Monorepo & Tooling**    | pnpm, Turborepo, Biome v2                                                                       | Workspace management, build caching, linting & formatting              |
| **Core Framework**        | React 19, Vite 8, TypeScript                                                                    | Fast SPA bundling with HMR and strict type safety                      |
| **Routing, Data & API**   | TanStack Router, TanStack Query, `openapi-fetch`                                                | File-based SPA routing, offline-first cache & typed OpenAPI 3.1 client |
| **Styling & UI**          | Tailwind CSS v4, shadcn/ui (`aria-luma`), React Aria                                            | Accessible, touch-friendly components for POS & mobile                 |
| **Icons & Typography**    | Lucide React, Inter Variable (`@fontsource-variable/inter`)                                     | Crisp vector icons and self-hosted variable fonts                      |
| **PWA & Offline Caching** | `vite-plugin-pwa`, Workbox, `@vite-pwa/assets-generator`                                        | Installable Web App, asset precaching, controlled update prompts       |
| **Native Mobile Runtime** | Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, `@capacitor/preferences`) | Wraps the web bundle into native Android & iOS apps                    |
| **Logging**               | LogTape (`@logtape/logtape`)                                                                    | Lightweight, structured client-side diagnostics                        |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>= 22.13` (Node.js 24 LTS or 26 Active LTS recommended)
- **pnpm** `12.16.1`

### Installation

```bash
pnpm install
```

### OpenAPI Client Codegen

```bash
pnpm --filter @foodapp/frontend api:generate          # Sync from running backend (/api/doc)
pnpm --filter @foodapp/frontend api:generate:offline  # Generate from local contracts/open-api.json
```

### Development (Web & LAN Mobile Preview)

```bash
pnpm --filter @foodapp/frontend dev --host
```
Starts the Vite dev server with `--host` enabled so you can open it on both your desktop browser and mobile devices on the same Wi-Fi network.

### Production PWA Build & Preview

```bash
pnpm --filter @foodapp/frontend build
pnpm --filter @foodapp/frontend preview --host
```

### Sync Bundle to Native Mobile Projects (Android & iOS)

```bash
pnpm --filter @foodapp/frontend cap:sync
```

### Code Quality (Biome)

```bash
pnpm biome check apps/frontend          # Run linter & formatter check
pnpm biome check --write apps/frontend  # Auto-fix lint & format issues
```

---

## 📖 Additional Documentation

- **[MOBILE_AND_PWA.md](./MOBILE_AND_PWA.md)** — Full walkthrough of PWA offline verification, update prompt testing, and cloud/local Android & iOS testing.
- **[CAPACITOR_HEALTH_CHECK.md](./CAPACITOR_HEALTH_CHECK.md)** — Guidelines and GitHub Actions CI workflow to keep Android/iOS builds healthy while developing PWA-first.
