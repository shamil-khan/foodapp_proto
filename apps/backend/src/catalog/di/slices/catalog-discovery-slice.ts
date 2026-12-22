import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type DiscoverDishesQuery,
  DiscoverDishesQueryHandler,
  type DiscoverDishesResultDto,
} from '@/catalog/application/items/discover-dishes-query-handler';
import {
  type GetBranchMenuSnapshotQuery,
  GetBranchMenuSnapshotQueryHandler,
} from '@/catalog/application/items/get-branch-menu-snapshot-query-handler';
import type { CompiledMenuSnapshot } from '@/catalog/domain/menu-snapshot-builder';
import { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import { CatalogSnapshotRepository } from '@/catalog/infrastructure/catalog-snapshot-repository';
import { CatalogController } from '@/catalog/services/catalog-controller';
import type { QueryBus } from '@/core/application/cqrs';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';

// Type-safe CQRS contract declarations for public dish discovery and branch menu snapshots
declare module '@/core/application/cqrs' {
  interface AppQueryMap {
    DiscoverDishes: QuerySpec<DiscoverDishesQuery, DiscoverDishesResultDto>;
    GetBranchMenuSnapshot: QuerySpec<GetBranchMenuSnapshotQuery, CompiledMenuSnapshot | null>;
  }
}

export const CATALOG_DISCOVERY_TOKENS = {
  LOOKUP_ADAPTER: 'catalogLookupAdapter',
  SNAPSHOT_REPO: 'catalogSnapshotRepo',
  DISCOVER_DISHES_HANDLER: 'discoverDishesQueryHandler',
  GET_MENU_SNAPSHOT_HANDLER: 'getBranchMenuSnapshotQueryHandler',
  CONTROLLER: 'catalogController',
} as const;

export type CatalogDiscoveryProvides = {
  catalogLookupAdapter: Spec<CatalogLookupAdapter, 'singleton'>;
  catalogSnapshotRepo: Spec<CatalogSnapshotRepository, 'singleton'>;
  discoverDishesQueryHandler: Spec<DiscoverDishesQueryHandler, 'singleton'>;
  getBranchMenuSnapshotQueryHandler: Spec<GetBranchMenuSnapshotQueryHandler, 'singleton'>;
  catalogController: WithRequirements<Spec<CatalogController, 'scoped'>, 'log' | 'request'>;
};

// Registers shared CatalogLookupAdapter, CatalogSnapshotRepository, discovery handlers, and CatalogController
export function registerCatalogDiscoveryBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & CatalogDiscoveryProvides> {
  return container
    .registerClass(
      CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
      CatalogLookupAdapter,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_DISCOVERY_TOKENS.SNAPSHOT_REPO,
      CatalogSnapshotRepository,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_DISCOVERY_TOKENS.DISCOVER_DISHES_HANDLER,
      DiscoverDishesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_DISCOVERY_TOKENS.GET_MENU_SNAPSHOT_HANDLER,
      GetBranchMenuSnapshotQueryHandler,
      [
        CATALOG_DISCOVERY_TOKENS.SNAPSHOT_REPO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_DISCOVERY_TOKENS.CONTROLLER,
      CatalogController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires storefront dish discovery and menu snapshot queries onto QueryBus
export function registerCatalogDiscoveryQueries(
  c: ContextResolver<InferContextResolved<CatalogDiscoveryProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('DiscoverDishes', c.get(CATALOG_DISCOVERY_TOKENS.DISCOVER_DISHES_HANDLER));
  queryBus.register(
    'GetBranchMenuSnapshot',
    c.get(CATALOG_DISCOVERY_TOKENS.GET_MENU_SNAPSHOT_HANDLER),
  );
}
