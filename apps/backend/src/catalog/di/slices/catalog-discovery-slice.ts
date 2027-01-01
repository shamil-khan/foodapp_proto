import type { Container, Spec } from '@inferdi/inferdi';
import {
  type DiscoverDishesQuery,
  DiscoverDishesQueryHandler,
  type DiscoverDishesResultDto,
} from '@/catalog/application/items/discover-dishes-query-handler';
import {
  type GetBranchCatalogSnapshotQuery,
  GetBranchCatalogSnapshotQueryHandler,
} from '@/catalog/application/items/get-branch-catalog-snapshot-query-handler';
import type { CompiledCatalogSnapshot } from '@/catalog/domain/catalog-snapshot-builder';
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
    GetBranchCatalogSnapshot: QuerySpec<
      GetBranchCatalogSnapshotQuery,
      CompiledCatalogSnapshot | null
    >;
  }
}

export const CATALOG_DISCOVERY_TOKENS = {
  LOOKUP_ADAPTER: 'catalogLookupAdapter',
  SNAPSHOT_REPO: 'catalogSnapshotRepo',
  DISCOVER_DISHES_HANDLER: 'discoverDishesQueryHandler',
  GET_CATALOG_SNAPSHOT_HANDLER: 'getBranchCatalogSnapshotQueryHandler',
  CONTROLLER: 'catalogController',
} as const;

export type CatalogDiscoveryProvides = {
  catalogLookupAdapter: Spec<CatalogLookupAdapter, 'singleton'>;
  catalogSnapshotRepo: Spec<CatalogSnapshotRepository, 'singleton'>;
  discoverDishesQueryHandler: Spec<DiscoverDishesQueryHandler, 'singleton'>;
  getBranchCatalogSnapshotQueryHandler: Spec<GetBranchCatalogSnapshotQueryHandler, 'singleton'>;
  catalogController: Spec<CatalogController, 'singleton'>;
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
      CATALOG_DISCOVERY_TOKENS.GET_CATALOG_SNAPSHOT_HANDLER,
      GetBranchCatalogSnapshotQueryHandler,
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
        CORE_TOKENS.QUERY_BUS,
      ],
      'singleton',
    );
}

// Wires storefront dish discovery and menu snapshot queries onto QueryBus
export function registerCatalogDiscoveryQueries(
  c: ContextResolver<InferContextResolved<CatalogDiscoveryProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('DiscoverDishes', c.get(CATALOG_DISCOVERY_TOKENS.DISCOVER_DISHES_HANDLER));
  queryBus.register(
    'GetBranchCatalogSnapshot',
    c.get(CATALOG_DISCOVERY_TOKENS.GET_CATALOG_SNAPSHOT_HANDLER),
  );
}
