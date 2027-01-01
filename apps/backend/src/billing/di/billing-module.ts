import {
  type BillingSettlementProvides,
  registerBillingSettlementBindings,
  registerBillingSettlementCommands,
  registerBillingSettlementQueries,
  registerBillingSettlementSubscribers,
} from '@/billing/di/slices/billing-settlement-slice';
import {
  type BillingSubscriptionProvides,
  registerBillingSubscriptionBindings,
  registerBillingSubscriptionCommands,
  registerBillingSubscriptionQueries,
  registerBillingSubscriptionSubscribers,
} from '@/billing/di/slices/billing-subscription-slice';
import { billingRoutes } from '@/billing/services/billing-routes';
import { defineBoundedContext } from '@/core/di/bounded-context';

type BillingProvides = BillingSettlementProvides & BillingSubscriptionProvides;

// Self-contained Billing bounded context composing Settlement and Subscription vertical slices
export const billingModule = defineBoundedContext<BillingProvides>({
  name: 'Billing',
  module: (container) =>
    container.use(registerBillingSettlementBindings).use(registerBillingSubscriptionBindings),
  commands: (c, commandBus) => {
    registerBillingSettlementCommands(c, commandBus);
    registerBillingSubscriptionCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerBillingSettlementQueries(c, queryBus);
    registerBillingSubscriptionQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerBillingSettlementSubscribers(scope, bus);
    registerBillingSubscriptionSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api/billing',
      router: billingRoutes,
    },
  ],
});
