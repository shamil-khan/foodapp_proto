import type { Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type BrandAdminProvides,
  registerBrandAdminBindings,
  registerBrandAdminCommands,
  registerBrandAdminQueries,
  registerBrandAdminSubscribers,
} from '@/brand/di/slices/brand-admin-slice';
import {
  type BrandBranchesProvides,
  registerBrandBranchesBindings,
  registerBrandBranchesCommands,
  registerBrandBranchesQueries,
  registerBrandBranchesSubscribers,
} from '@/brand/di/slices/brand-branches-slice';
import {
  type BrandOnboardingProvides,
  registerBrandOnboardingBindings,
  registerBrandOnboardingCommands,
  registerBrandOnboardingSubscribers,
} from '@/brand/di/slices/brand-onboarding-slice';
import { BrandController } from '@/brand/services/brand-controller';
import { adminBrandRoutes, brandRoutes, posBrandRoutes } from '@/brand/services/brand-routes';
import { defineBoundedContext } from '@/core/di/bounded-context';
import { CORE_TOKENS } from '@/core/di/core-tokens';

const BRAND_TOKENS = {
  CONTROLLER: 'brandController',
} as const;

type BrandProvides = BrandOnboardingProvides &
  BrandBranchesProvides &
  BrandAdminProvides & {
    brandController: WithRequirements<Spec<BrandController, 'scoped'>, 'log' | 'request'>;
  };

// Self-contained Brand bounded context composing onboarding, branches, and admin slices via container.use(...)
export const brandModule = defineBoundedContext<BrandProvides>({
  name: 'Brand',
  module: (container) =>
    container
      .use(registerBrandOnboardingBindings)
      .use(registerBrandBranchesBindings)
      .use(registerBrandAdminBindings)
      .registerClass(
        BRAND_TOKENS.CONTROLLER,
        BrandController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    registerBrandOnboardingCommands(c, commandBus);
    registerBrandBranchesCommands(c, commandBus);
    registerBrandAdminCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerBrandBranchesQueries(c, queryBus);
    registerBrandAdminQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerBrandOnboardingSubscribers(scope, bus);
    registerBrandBranchesSubscribers(scope, bus);
    registerBrandAdminSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api/brands',
      router: brandRoutes,
    },
    {
      basePath: '/api/pos/brands',
      router: posBrandRoutes,
    },
    {
      basePath: '/api/admin',
      router: adminBrandRoutes,
    },
  ],
});
