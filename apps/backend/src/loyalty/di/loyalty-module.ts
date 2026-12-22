import { defineBoundedContext } from '@/core/di/bounded-context';
import {
  type LoyaltyGovernanceProvides,
  registerLoyaltyGovernanceBindings,
  registerLoyaltyGovernanceCommands,
  registerLoyaltyGovernanceSubscribers,
} from '@/loyalty/di/slices/loyalty-governance-slice';
import {
  type LoyaltyWalletProvides,
  registerLoyaltyWalletBindings,
  registerLoyaltyWalletCommands,
  registerLoyaltyWalletQueries,
  registerLoyaltyWalletSubscribers,
} from '@/loyalty/di/slices/loyalty-wallet-slice';
import { loyaltyRoutes } from '@/loyalty/services/loyalty-routes';

type LoyaltyProvides = LoyaltyWalletProvides & LoyaltyGovernanceProvides;

// Bounded context definition for customer/merchant point wallets, holds, governance, and audit clawbacks
export const loyaltyModule = defineBoundedContext<LoyaltyProvides>({
  name: 'Loyalty',
  module: (container) =>
    container.use(registerLoyaltyWalletBindings).use(registerLoyaltyGovernanceBindings),
  commands: (c, commandBus) => {
    registerLoyaltyWalletCommands(c, commandBus);
    registerLoyaltyGovernanceCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerLoyaltyWalletQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerLoyaltyWalletSubscribers(scope, bus);
    registerLoyaltyGovernanceSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api/loyalty',
      router: loyaltyRoutes,
    },
  ],
});
