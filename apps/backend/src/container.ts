import { BOOTSTRAP_ACTOR_ID } from '@foodapp/db';
import type { InferdiHonoScopeEnv } from '@inferdi/hono';
import type { Container } from '@inferdi/inferdi';
import {
  type BillingProvides,
  type BillingResolved,
  billingModule,
} from '@/billing/di/billing-module';
import { type BrandProvides, type BrandResolved, brandModule } from '@/brand/di/brand-module';
import {
  type CatalogProvides,
  type CatalogResolved,
  catalogModule,
} from '@/catalog/di/catalog-module';
import type { RequestContext } from '@/core/application/authorization';
import {
  type CommandBus,
  InMemoryCommandBus,
  InMemoryQueryBus,
  type QueryBus,
} from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import {
  type BoundedContextBuilder,
  CORE_TOKENS,
  type ContextResolver,
  type CoreWithBusDeps,
  coreContainer,
  type DisposableScope,
  setChildScopeFactory,
  sharedEventBus,
  sharedIdempotencyStore,
} from '@/core/di/core-container';
import { type IamProvides, type IamResolved, iamModule } from '@/iam/di/iam-module';
import { AppLogger } from '@/logger';
import {
  type LoyaltyProvides,
  type LoyaltyResolved,
  loyaltyModule,
} from '@/loyalty/di/loyalty-module';
import { type OrdersProvides, type OrdersResolved, ordersModule } from '@/orders/di/orders-module';
import {
  type SupportProvides,
  type SupportResolved,
  supportModule,
} from '@/support/di/support-module';

export type { RequestContext };

export { sharedIdempotencyStore };

/**
 * ============================================================================
 * MODULAR MONOLITH COMPOSITION ROOT & BOUNDED CONTEXT WIRING
 * ============================================================================
 * Each bounded context is a self-contained vertical slice located at
 * `src/<context>/di/<context>-module.ts`. Contexts depend ONLY on `CoreWithBusDeps`
 * (`src/core/di/core-container.ts`) and never import sibling contexts directly
 * (enforced by `tests/unit/architecture.context-isolation.spec.ts`).
 *
 * Microservice extraction path:
 * To deploy any context (e.g. `billing` or `orders`) as a standalone service,
 * create a dedicated entrypoint that registers `COMMAND_BUS` + `QUERY_BUS` on
 * `coreContainer`, chains `.use(targetModule.module)`, and mounts `targetModule.routes()`
 * without modifying internal domain/application/service code.
 *
 * ----------------------------------------------------------------------------
 * HOW TO CREATE & REGISTER A NEW BOUNDED CONTEXT MODULE (e.g. "Inventory")
 * ----------------------------------------------------------------------------
 * Step 1: Create `apps/backend/src/inventory/di/inventory-module.ts`:
 *   - Define `const INVENTORY_TOKENS = { REPO: 'inventoryRepo', ... } as const;`
 *   - Define `export type InventoryProvides = { ... }` (all singletons, scoped
 *     handlers, and the context HTTP controller).
 *   - Define `export type InventoryResolved = { ... }` (handlers resolved inside
 *     `commands` and `queries` registration callbacks).
 *   - Export `export const inventoryModule = defineBoundedContext<InventoryProvides, InventoryResolved>({
 *       name: 'Inventory',
 *       commandDeps: [INVENTORY_TOKENS.UPDATE_STOCK_HANDLER],
 *       queryDeps: [INVENTORY_TOKENS.GET_STOCK_HANDLER],
 *       module: (container) => container.registerClass(...),
 *       commands: (c, commandBus) => {
 *         commandBus.register('UpdateStock', c.get(INVENTORY_TOKENS.UPDATE_STOCK_HANDLER), {
 *           requiredPermission: 'catalog:price:update',
 *         });
 *       },
 *       queries: (c, queryBus) => {
 *         queryBus.register('GetStock', c.get(INVENTORY_TOKENS.GET_STOCK_HANDLER));
 *       },
 *       // Optional: register async DomainEvent listeners on the shared EventBus
 *       subscribers: (scope, bus) => {
 *         scope.get<StockEventHandler>(INVENTORY_TOKENS.EVENT_HANDLER).register(bus);
 *       },
 *       // Optional: register global `/api/*` Hono middlewares (runs after `createInitDiScope`)
 *       middlewares: () => [],
 *       // Optional: mount OpenAPIHono sub-routers automatically in `app.ts`
 *       routes: () => [{ basePath: '/api/inventory', router: inventoryRoutes }],
 *     });`
 *
 * Step 2: Wire the module into this file (`apps/backend/src/container.ts`):
 *   - Import `InventoryProvides`, `InventoryResolved`, and `inventoryModule`.
 *   - Intersect `InventoryProvides` into `AllContextProvides` and
 *     `InventoryResolved` into `AllContextResolved`.
 *   - Append `inventoryModule` to `BOUNDED_CONTEXTS`.
 *   - Chain `.use(inventoryModule.module)` onto `rootContainer`.
 *
 * Step 3: Verify isolation & compilation:
 *   - Add `inventory` to `CONTEXT_NAMES` in `tests/unit/architecture.context-isolation.spec.ts`
 *     and assert `scope.get('inventoryController')` resolves cleanly.
 * ============================================================================
 */

type AllContextProvides = BrandProvides &
  IamProvides &
  SupportProvides &
  CatalogProvides &
  LoyaltyProvides &
  BillingProvides &
  OrdersProvides;

type AllContextResolved = BrandResolved &
  IamResolved &
  SupportResolved &
  CatalogResolved &
  LoyaltyResolved &
  BillingResolved &
  OrdersResolved;

export type RootContainerDeps = CoreWithBusDeps & AllContextProvides;

/**
 * Ordered registry of all active bounded contexts.
 * Drives:
 * 1. Request-scoped `CommandBus` & `QueryBus` handler bindings (`rootContainer`).
 * 2. Process-wide `EventBus` domain event subscriptions (`registerDomainEventSubscribers`).
 * 3. Global `/api/*` middlewares and HTTP sub-router mounts (`createApp` in `src/app.ts`).
 */
export const BOUNDED_CONTEXTS: readonly BoundedContextBuilder<
  AllContextProvides,
  AllContextResolved
>[] = [
  brandModule,
  iamModule,
  supportModule,
  catalogModule,
  loyaltyModule,
  billingModule,
  ordersModule,
];

/**
 * Root Inferdi DI container composing shared `coreContainer` infrastructure,
 * request-scoped CQRS buses, and every bounded context module.
 */
export const rootContainer: Container<RootContainerDeps> = coreContainer
  .registerFactory(
    CORE_TOKENS.COMMAND_BUS,
    (c): CommandBus => {
      const bus = new InMemoryCommandBus(c.get(CORE_TOKENS.LOG), c.get(CORE_TOKENS.AUTHZ));
      for (const ctx of BOUNDED_CONTEXTS) {
        ctx.commands(c as unknown as ContextResolver<AllContextResolved>, bus);
      }
      return bus;
    },
    [
      CORE_TOKENS.LOG,
      CORE_TOKENS.AUTHZ,
    ],
    'scoped',
  )
  .registerFactory(
    CORE_TOKENS.QUERY_BUS,
    (c): QueryBus => {
      const bus = new InMemoryQueryBus(c.get(CORE_TOKENS.AUTHZ));
      for (const ctx of BOUNDED_CONTEXTS) {
        ctx.queries(c as unknown as ContextResolver<AllContextResolved>, bus);
      }
      return bus;
    },
    [
      CORE_TOKENS.AUTHZ,
    ],
    'scoped',
  )
  .use(iamModule.module)
  .use(supportModule.module)
  .use(brandModule.module)
  .use(catalogModule.module)
  .use(loyaltyModule.module)
  .use(billingModule.module)
  .use(ordersModule.module);

/**
 * Automatically derived map of every singleton and request-scoped service token
 * available via `c.var.di.get(...)`.
 */
export type ScopeServices = Container.Resolve<Container<RootContainerDeps>>;

export interface RequestScope {
  get<K extends keyof ScopeServices>(key: K): ScopeServices[K];
  dispose(): Promise<void>;
}

// Late-bind `CORE_TOKENS.SCOPE_FACTORY` so background event handlers (e.g. Billing, Loyalty)
// can spawn isolated per-event request scopes without importing `container.ts`.
setChildScopeFactory((inputs) => rootContainer.createScope(inputs) as unknown as DisposableScope);

/**
 * Subscribes all bounded context domain event listeners once at module load time
 * using a dedicated `bootScope` so handlers are never duplicated per HTTP request.
 */
function registerDomainEventSubscribers(scope: RequestScope, bus: InMemoryEventBus): void {
  for (const ctx of BOUNDED_CONTEXTS) {
    ctx.subscribers?.(scope as unknown as DisposableScope, bus);
  }
}

const bootScope: RequestScope = rootContainer.createScope({
  request: {
    requestId: 'bootstrap',
    actorId: BOOTSTRAP_ACTOR_ID,
    actorSource: 'ANONYMOUS',
    permissions: [],
  },
  log: new AppLogger('bootstrap'),
});

registerDomainEventSubscribers(bootScope, sharedEventBus);

export type AppEnv = InferdiHonoScopeEnv<RequestScope>;
