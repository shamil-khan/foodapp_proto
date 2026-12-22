import {
  type CatalogDiscoveryProvides,
  registerCatalogDiscoveryBindings,
  registerCatalogDiscoveryQueries,
} from '@/catalog/di/slices/catalog-discovery-slice';
import {
  type CatalogManagementProvides,
  registerCatalogManagementBindings,
  registerCatalogManagementCommands,
  registerCatalogManagementQueries,
  registerCatalogManagementSubscribers,
} from '@/catalog/di/slices/catalog-management-slice';
import {
  type CatalogPricingProvides,
  registerCatalogPricingBindings,
  registerCatalogPricingCommands,
  registerCatalogPricingQueries,
  registerCatalogPricingSubscribers,
} from '@/catalog/di/slices/catalog-pricing-slice';
import { catalogRoutes, posCatalogRoutes } from '@/catalog/services/catalog-routes';
import { defineBoundedContext } from '@/core/di/bounded-context';

type CatalogProvides = CatalogDiscoveryProvides &
  CatalogManagementProvides &
  CatalogPricingProvides;

// Bounded context definition composing Discovery, Management, and Pricing vertical slices
export const catalogModule = defineBoundedContext<CatalogProvides>({
  name: 'Catalog',
  module: (container) =>
    container
      .use(registerCatalogDiscoveryBindings)
      .use(registerCatalogManagementBindings)
      .use(registerCatalogPricingBindings),
  commands: (c, commandBus) => {
    registerCatalogManagementCommands(c, commandBus);
    registerCatalogPricingCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerCatalogDiscoveryQueries(c, queryBus);
    registerCatalogManagementQueries(c, queryBus);
    registerCatalogPricingQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerCatalogManagementSubscribers(scope, bus);
    registerCatalogPricingSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api/catalog',
      router: catalogRoutes,
    },
    {
      basePath: '/api/pos/catalog',
      router: posCatalogRoutes,
    },
  ],
});
