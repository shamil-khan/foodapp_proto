import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { BillingSettlementEventHandler } from '@/billing/application/billing-event-handler';
import {
  BillingSettlementService,
  RefundOrderHandler,
  SettleMerchantHandler,
} from '@/billing/application/commands';
import { GetRestaurantBillingHandler } from '@/billing/application/queries';
import { BillingRepository } from '@/billing/infrastructure/billing-repository';
import { DeterministicMockGateway } from '@/billing/infrastructure/mocks/deterministic-mock-gateway';
import { MockCardTerminalAdapter } from '@/billing/infrastructure/mocks/mock-card-terminal';
import { BillingController } from '@/billing/services/billing-controller';
import { billingRoutes } from '@/billing/services/billing-routes';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { AppLogger } from '@/logger';

const BILLING_TOKENS = {
  REPO: 'billingRepo',
  GATEWAY: 'paymentGateway',
  CARD_TERMINAL: 'cardTerminal',
  SETTLEMENT_SERVICE: 'billingSettlementService',
  SETTLEMENT_SERVICE_FACTORY: 'billingSettlementServiceFactory',
  EVENT_HANDLER: 'billingSettlementEventHandler',
  GET_RESTAURANT_BILLING_HANDLER: 'getRestaurantBillingHandler',
  REFUND_ORDER_HANDLER: 'refundOrderHandler',
  SETTLE_MERCHANT_HANDLER: 'settleMerchantHandler',
  CONTROLLER: 'billingController',
} as const;

export type BillingProvides = {
  billingRepo: WithRequirements<Spec<BillingRepository, 'scoped'>, 'request'>;
  paymentGateway: Spec<DeterministicMockGateway, 'singleton'>;
  cardTerminal: Spec<MockCardTerminalAdapter, 'singleton'>;
  billingSettlementService: WithRequirements<Spec<BillingSettlementService, 'scoped'>, 'request'>;
  billingSettlementServiceFactory: Spec<ScopedFactory<BillingSettlementService>, 'singleton'>;
  billingSettlementEventHandler: Spec<BillingSettlementEventHandler, 'singleton'>;
  getRestaurantBillingHandler: WithRequirements<
    Spec<GetRestaurantBillingHandler, 'scoped'>,
    'request'
  >;
  refundOrderHandler: WithRequirements<Spec<RefundOrderHandler, 'scoped'>, 'request'>;
  settleMerchantHandler: WithRequirements<Spec<SettleMerchantHandler, 'scoped'>, 'request'>;
  billingController: WithRequirements<Spec<BillingController, 'scoped'>, 'log' | 'request'>;
};

export type BillingResolved = {
  getRestaurantBillingHandler: GetRestaurantBillingHandler;
  refundOrderHandler: RefundOrderHandler;
  settleMerchantHandler: SettleMerchantHandler;
};

export const billingModule = defineBoundedContext<BillingProvides, BillingResolved>({
  name: 'Billing',
  commandDeps: [
    BILLING_TOKENS.REFUND_ORDER_HANDLER,
    BILLING_TOKENS.SETTLE_MERCHANT_HANDLER,
  ],
  queryDeps: [
    BILLING_TOKENS.GET_RESTAURANT_BILLING_HANDLER,
  ],
  module: (container) =>
    container
      .registerFactory(
        BILLING_TOKENS.SETTLEMENT_SERVICE_FACTORY,
        (c): ScopedFactory<BillingSettlementService> => {
          const createScope = c.get(CORE_TOKENS.SCOPE_FACTORY);
          return (request) => {
            const scope = createScope({
              request,
              log: new AppLogger(request.requestId),
            });
            return {
              service: scope.get<BillingSettlementService>(BILLING_TOKENS.SETTLEMENT_SERVICE),
              dispose: () => scope.dispose(),
            };
          };
        },
        [
          CORE_TOKENS.SCOPE_FACTORY,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.EVENT_HANDLER,
        BillingSettlementEventHandler,
        [
          CORE_TOKENS.UOW,
          BILLING_TOKENS.SETTLEMENT_SERVICE_FACTORY,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.REPO,
        BillingRepository,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(BILLING_TOKENS.GATEWAY, DeterministicMockGateway, [], 'singleton')
      .registerClass(BILLING_TOKENS.CARD_TERMINAL, MockCardTerminalAdapter, [], 'singleton')
      .registerClass(
        BILLING_TOKENS.SETTLEMENT_SERVICE,
        BillingSettlementService,
        [
          CORE_TOKENS.UOW,
          BILLING_TOKENS.REPO,
          CORE_TOKENS.EVENT_BUS,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.GET_RESTAURANT_BILLING_HANDLER,
        GetRestaurantBillingHandler,
        [
          CORE_TOKENS.READ_REPO,
          BILLING_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.REFUND_ORDER_HANDLER,
        RefundOrderHandler,
        [
          CORE_TOKENS.UOW,
          BILLING_TOKENS.REPO,
          BILLING_TOKENS.GATEWAY,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.SETTLE_MERCHANT_HANDLER,
        SettleMerchantHandler,
        [
          CORE_TOKENS.UOW,
          BILLING_TOKENS.REPO,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.CONTROLLER,
        BillingController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register('RefundOrder', c.get(BILLING_TOKENS.REFUND_ORDER_HANDLER), {
      requiredPermission: 'orders:settle',
    });
    commandBus.register('SettleMerchant', c.get(BILLING_TOKENS.SETTLE_MERCHANT_HANDLER));
  },
  queries: (c, queryBus) => {
    queryBus.register(
      'GetRestaurantBilling',
      c.get(BILLING_TOKENS.GET_RESTAURANT_BILLING_HANDLER),
      {
        requiredPermission: 'ledger:read',
      },
    );
  },
  subscribers: (scope, bus) => {
    scope.get<BillingSettlementEventHandler>(BILLING_TOKENS.EVENT_HANDLER).register(bus);
  },
  routes: () => [
    {
      basePath: '/api/billing',
      router: billingRoutes,
    },
  ],
});
