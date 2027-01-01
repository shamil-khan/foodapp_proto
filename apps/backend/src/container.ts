import { BOOTSTRAP_ACTOR_ID } from '@foodapp/db';
import type { InferdiHonoScopeEnv } from '@inferdi/hono';
import type { Container } from '@inferdi/inferdi';
import { billingModule } from '@/billing/di/billing-module';
import { brandModule } from '@/brand/di/brand-module';
import { catalogModule } from '@/catalog/di/catalog-module';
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
  type ContextResolver,
  type InferContextResolved,
  installBoundedContextModule,
} from '@/core/di/bounded-context';
import { coreContainer, sharedEventBus, sharedIdempotencyStore } from '@/core/di/core-container';
import {
  CORE_TOKENS,
  type CoreWithBusDeps,
  type DisposableScope,
  getAmbientScope,
  setChildScopeFactory,
  setFallbackAmbientScope,
} from '@/core/di/core-tokens';
import { iamModule } from '@/iam/di/iam-module';
import { AppLogger } from '@/logger';
import { loyaltyModule } from '@/loyalty/di/loyalty-module';
import { ordersModule } from '@/orders/di/orders-module';
import { supportModule } from '@/support/di/support-module';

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
 * `coreContainer`, installs `targetModule` via `installBoundedContextModule`, and mounts
 * `targetModule.routes()` without modifying internal domain/application/service code.
 *
 * ----------------------------------------------------------------------------
 * HOW TO CREATE & REGISTER A NEW BOUNDED CONTEXT MODULE (e.g. "Inventory")
 * ----------------------------------------------------------------------------
 * Step 1: Create `apps/backend/src/inventory/di/inventory-module.ts`:
 *   - Keep `InventoryProvides` and `INVENTORY_TOKENS` private to the module.
 *   - Export ONLY `export const inventoryModule = defineBoundedContext<InventoryProvides>({
 *       name: 'Inventory',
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
 *   - Import `inventoryModule` and append it to `BOUNDED_CONTEXTS` below.
 *   - Install `inventoryModule` inside `registerCommerceModules(...)` using `installBoundedContextModule`.
 *
 * Step 3: Verify isolation & compilation:
 *   - Add `inventory` to `CONTEXT_NAMES` in `tests/unit/architecture.context-isolation.spec.ts`
 *     and assert `scope.get('inventoryController')` resolves cleanly.
 * ============================================================================
 */

// Converts a union of bounded-context service maps into a single intersected record type
type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;

// Extracts the `TProvides` service map from a BoundedContextBuilder type without importing module internals
type ContextProvidesOf<T> = T extends BoundedContextBuilder<infer TProvides> ? TProvides : never;

/**
 * Ordered registry of all active bounded contexts.
 * Drives:
 * 1. Automatic type derivation for `RootContainerDeps` & `ScopeServices`.
 * 2. Request-scoped `CommandBus` & `QueryBus` handler bindings (`rootContainer`).
 * 3. Process-wide `EventBus` domain event subscriptions (`registerDomainEventSubscribers`).
 * 4. Global `/api/*` middlewares and HTTP sub-router mounts (`createApp` in `src/app.ts`).
 */
export const BOUNDED_CONTEXTS = [
  brandModule,
  iamModule,
  supportModule,
  catalogModule,
  loyaltyModule,
  billingModule,
  ordersModule,
] as const;

type RegisteredContext = (typeof BOUNDED_CONTEXTS)[number];

type AllContextProvides = UnionToIntersection<ContextProvidesOf<RegisteredContext>>;

type AllContextResolved = InferContextResolved<AllContextProvides>;

export type RootContainerDeps = CoreWithBusDeps & AllContextProvides;

const sharedCommandBus: CommandBus = new InMemoryCommandBus();

const sharedQueryBus: QueryBus = new InMemoryQueryBus();

// Registers singleton CommandBus and QueryBus instances onto coreContainer
function createBusContainer(): Container<CoreWithBusDeps> {
  return coreContainer
    .registerValue<typeof CORE_TOKENS.COMMAND_BUS, CommandBus>(
      CORE_TOKENS.COMMAND_BUS,
      sharedCommandBus,
    )
    .registerValue<typeof CORE_TOKENS.QUERY_BUS, QueryBus>(CORE_TOKENS.QUERY_BUS, sharedQueryBus);
}

// Registers identity, support, and brand modules with duplicate-token detection
function registerIdentityAndBrandModules(base: Container<CoreWithBusDeps>) {
  const withIam = installBoundedContextModule(base, iamModule);
  const withSupport = installBoundedContextModule(withIam, supportModule);
  return installBoundedContextModule(withSupport, brandModule);
}

// Registers catalog, loyalty, billing, and orders modules with duplicate-token detection
function registerCommerceModules(base: Container<CoreWithBusDeps>) {
  const withCatalog = installBoundedContextModule(base, catalogModule);
  const withLoyalty = installBoundedContextModule(withCatalog, loyaltyModule);
  const withBilling = installBoundedContextModule(withLoyalty, billingModule);
  return installBoundedContextModule(withBilling, ordersModule);
}

// Composes the singleton root Inferdi DI container using staged explicit module installation
function buildRootContainer(): Container<RootContainerDeps> {
  const withBuses = createBusContainer();
  const withIdentity = registerIdentityAndBrandModules(withBuses);
  const fullContainer = registerCommerceModules(
    withIdentity as unknown as Container<CoreWithBusDeps>,
  );
  return fullContainer as unknown as Container<RootContainerDeps>;
}

/**
 * Root Inferdi DI container composing shared `coreContainer` infrastructure,
 * request-scoped CQRS buses, and every bounded context module.
 */
export const rootContainer: Container<RootContainerDeps> = buildRootContainer();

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

setFallbackAmbientScope(bootScope as unknown as DisposableScope);

// Resolves scoped CommandHandlers and QueryHandlers lazily from the active AsyncLocalStorage request scope
const lazyAmbientResolver = {
  get(token: string) {
    return {
      execute(payload: unknown) {
        const handler = getAmbientScope().get<{
          execute(input: unknown): unknown;
        }>(token);
        return handler.execute(payload);
      },
    };
  },
} as unknown as ContextResolver<AllContextResolved>;

for (const ctx of BOUNDED_CONTEXTS) {
  ctx.commands(lazyAmbientResolver, sharedCommandBus);
  ctx.queries(lazyAmbientResolver, sharedQueryBus);
}

registerDomainEventSubscribers(bootScope, sharedEventBus);

export type AppEnv = InferdiHonoScopeEnv<RequestScope>;
