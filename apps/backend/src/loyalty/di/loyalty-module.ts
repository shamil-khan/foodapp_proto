import type { Spec, WithRequirements } from '@inferdi/inferdi';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { AppLogger } from '@/logger';
import {
  AuditLoyaltyEntryHandler,
  LoyaltySettlementService,
  UpdateLoyaltyGovernanceHandler,
} from '@/loyalty/application/commands';
import { LoyaltySettlementEventHandler } from '@/loyalty/application/loyalty-event-handler';
import { GetCustomerLoyaltyHandler } from '@/loyalty/application/queries';
import { LoyaltyRepository } from '@/loyalty/infrastructure/loyalty-repository';
import { LoyaltyController } from '@/loyalty/services/loyalty-controller';
import { loyaltyRoutes } from '@/loyalty/services/loyalty-routes';

const LOYALTY_TOKENS = {
  REPO: 'loyaltyRepo',
  SETTLEMENT_SERVICE: 'loyaltySettlementService',
  SETTLEMENT_SERVICE_FACTORY: 'loyaltySettlementServiceFactory',
  EVENT_HANDLER: 'loyaltySettlementEventHandler',
  GET_CUSTOMER_LOYALTY_HANDLER: 'getCustomerLoyaltyHandler',
  UPDATE_GOVERNANCE_HANDLER: 'updateLoyaltyGovernanceHandler',
  AUDIT_ENTRY_HANDLER: 'auditLoyaltyEntryHandler',
  CONTROLLER: 'loyaltyController',
} as const;

export type LoyaltyProvides = {
  loyaltyRepo: WithRequirements<Spec<LoyaltyRepository, 'scoped'>, 'request'>;
  loyaltySettlementService: WithRequirements<Spec<LoyaltySettlementService, 'scoped'>, 'request'>;
  loyaltySettlementServiceFactory: Spec<ScopedFactory<LoyaltySettlementService>, 'singleton'>;
  loyaltySettlementEventHandler: Spec<LoyaltySettlementEventHandler, 'singleton'>;
  getCustomerLoyaltyHandler: WithRequirements<Spec<GetCustomerLoyaltyHandler, 'scoped'>, 'request'>;
  updateLoyaltyGovernanceHandler: WithRequirements<
    Spec<UpdateLoyaltyGovernanceHandler, 'scoped'>,
    'request'
  >;
  auditLoyaltyEntryHandler: WithRequirements<Spec<AuditLoyaltyEntryHandler, 'scoped'>, 'request'>;
  loyaltyController: WithRequirements<Spec<LoyaltyController, 'scoped'>, 'log' | 'request'>;
};

export type LoyaltyResolved = {
  getCustomerLoyaltyHandler: GetCustomerLoyaltyHandler;
  updateLoyaltyGovernanceHandler: UpdateLoyaltyGovernanceHandler;
  auditLoyaltyEntryHandler: AuditLoyaltyEntryHandler;
};

export const loyaltyModule = defineBoundedContext<LoyaltyProvides, LoyaltyResolved>({
  name: 'Loyalty',
  commandDeps: [
    LOYALTY_TOKENS.UPDATE_GOVERNANCE_HANDLER,
    LOYALTY_TOKENS.AUDIT_ENTRY_HANDLER,
  ],
  queryDeps: [
    LOYALTY_TOKENS.GET_CUSTOMER_LOYALTY_HANDLER,
  ],
  module: (container) =>
    container
      .registerFactory(
        LOYALTY_TOKENS.SETTLEMENT_SERVICE_FACTORY,
        (c): ScopedFactory<LoyaltySettlementService> => {
          const createScope = c.get(CORE_TOKENS.SCOPE_FACTORY);
          return (request) => {
            const scope = createScope({
              request,
              log: new AppLogger(request.requestId),
            });
            return {
              service: scope.get<LoyaltySettlementService>(LOYALTY_TOKENS.SETTLEMENT_SERVICE),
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
        LOYALTY_TOKENS.EVENT_HANDLER,
        LoyaltySettlementEventHandler,
        [
          CORE_TOKENS.UOW,
          LOYALTY_TOKENS.SETTLEMENT_SERVICE_FACTORY,
          CORE_TOKENS.EVENT_BUS,
        ],
        'singleton',
      )
      .registerClass(
        LOYALTY_TOKENS.REPO,
        LoyaltyRepository,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        LOYALTY_TOKENS.SETTLEMENT_SERVICE,
        LoyaltySettlementService,
        [
          CORE_TOKENS.UOW,
          LOYALTY_TOKENS.REPO,
          CORE_TOKENS.CLOCK,
        ],
        'scoped',
      )
      .registerClass(
        LOYALTY_TOKENS.GET_CUSTOMER_LOYALTY_HANDLER,
        GetCustomerLoyaltyHandler,
        [
          CORE_TOKENS.READ_REPO,
          LOYALTY_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        LOYALTY_TOKENS.UPDATE_GOVERNANCE_HANDLER,
        UpdateLoyaltyGovernanceHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        LOYALTY_TOKENS.AUDIT_ENTRY_HANDLER,
        AuditLoyaltyEntryHandler,
        [
          CORE_TOKENS.UOW,
          LOYALTY_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        LOYALTY_TOKENS.CONTROLLER,
        LoyaltyController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register('UpdateLoyaltyGovernance', c.get(LOYALTY_TOKENS.UPDATE_GOVERNANCE_HANDLER));
    commandBus.register('AuditLoyaltyEntry', c.get(LOYALTY_TOKENS.AUDIT_ENTRY_HANDLER));
  },
  queries: (c, queryBus) => {
    queryBus.register('GetCustomerLoyalty', c.get(LOYALTY_TOKENS.GET_CUSTOMER_LOYALTY_HANDLER), {
      requiredPermission: 'loyalty:read',
    });
  },
  subscribers: (scope, bus) => {
    scope.get<LoyaltySettlementEventHandler>(LOYALTY_TOKENS.EVENT_HANDLER).register(bus);
  },
  routes: () => [
    {
      basePath: '/api/loyalty',
      router: loyaltyRoutes,
    },
  ],
});
