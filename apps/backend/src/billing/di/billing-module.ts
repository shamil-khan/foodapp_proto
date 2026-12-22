import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { BillingRefundRecordedEventHandler } from '@/billing/application/events/billing-refund-recorded-event-handler';
import { BillingSettlementRecordedEventHandler } from '@/billing/application/events/billing-settlement-recorded-event-handler';
import {
  MerchantLoyaltyOffsetAppliedEventHandler,
  type MerchantLoyaltyOffsetAppliedPayload,
} from '@/billing/application/events/merchant-loyalty-offset-applied-event-handler';
import { MerchantSettlementCreatedEventHandler } from '@/billing/application/events/merchant-settlement-created-event-handler';
import {
  OrderSettlementFinancialsRequestedEventHandler,
  type OrderSettlementFinancialsRequestedPayload,
} from '@/billing/application/events/order-settlement-financials-requested-event-handler';
import {
  type RefundOrderCommand,
  RefundOrderCommandHandler,
  type RefundOrderResultDto,
} from '@/billing/application/refunds/refund-order-command-handler';
import {
  type BrandBillingSummaryDto,
  type GetBrandBillingQuery,
  GetBrandBillingQueryHandler,
} from '@/billing/application/settlement/get-brand-billing-query-handler';
import {
  type RecordOrderFinancialsCommand,
  RecordOrderFinancialsCommandHandler,
} from '@/billing/application/settlement/record-order-financials-command-handler';
import {
  type SettleMerchantCommand,
  SettleMerchantCommandHandler,
  type SettleMerchantResultDto,
} from '@/billing/application/settlement/settle-merchant-command-handler';
import type {
  BillingRefundRecordedPayload,
  BillingSettlementRecordedPayload,
  MerchantSettlementCreatedPayload,
} from '@/billing/domain/billing-events';
import { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import { DeterministicMockGateway } from '@/billing/infrastructure/mocks/deterministic-mock-gateway';
import { MockCardTerminalAdapter } from '@/billing/infrastructure/mocks/mock-card-terminal';
import { BillingController } from '@/billing/services/billing-controller';
import { billingRoutes } from '@/billing/services/billing-routes';
import { defineBoundedContext } from '@/core/di/bounded-context';
import { CORE_TOKENS } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    RecordOrderFinancials: CommandSpec<RecordOrderFinancialsCommand, Result<void>>;
    RefundOrder: CommandSpec<RefundOrderCommand, Result<RefundOrderResultDto>>;
    SettleMerchant: CommandSpec<SettleMerchantCommand, Result<SettleMerchantResultDto>>;
  }

  interface AppQueryMap {
    GetBrandBilling: QuerySpec<GetBrandBillingQuery, BrandBillingSummaryDto>;
  }
}

const BILLING_TOKENS = {
  LOOKUP_ADAPTER: 'billingLookupAdapter',
  GATEWAY: 'paymentGateway',
  CARD_TERMINAL: 'cardTerminal',
  RECORD_FINANCIALS_HANDLER: 'recordOrderFinancialsHandler',
  ORDER_FINANCIALS_EVENT_HANDLER: 'orderSettlementFinancialsRequestedEventHandler',
  LOYALTY_OFFSET_EVENT_HANDLER: 'merchantLoyaltyOffsetAppliedEventHandler',
  SETTLEMENT_RECORDED_EVENT_HANDLER: 'billingSettlementRecordedEventHandler',
  REFUND_RECORDED_EVENT_HANDLER: 'billingRefundRecordedEventHandler',
  SETTLEMENT_CREATED_EVENT_HANDLER: 'merchantSettlementCreatedEventHandler',
  GET_BRAND_BILLING_HANDLER: 'getBrandBillingHandler',
  REFUND_ORDER_HANDLER: 'refundOrderHandler',
  SETTLE_MERCHANT_HANDLER: 'settleMerchantHandler',
  CONTROLLER: 'billingController',
} as const;

type BillingProvides = {
  billingLookupAdapter: Spec<BillingLookupAdapter, 'singleton'>;
  paymentGateway: Spec<DeterministicMockGateway, 'singleton'>;
  cardTerminal: Spec<MockCardTerminalAdapter, 'singleton'>;
  recordOrderFinancialsHandler: Spec<RecordOrderFinancialsCommandHandler, 'singleton'>;
  orderSettlementFinancialsRequestedEventHandler: Spec<
    OrderSettlementFinancialsRequestedEventHandler,
    'singleton'
  >;
  merchantLoyaltyOffsetAppliedEventHandler: Spec<
    MerchantLoyaltyOffsetAppliedEventHandler,
    'singleton'
  >;
  billingSettlementRecordedEventHandler: Spec<BillingSettlementRecordedEventHandler, 'singleton'>;
  billingRefundRecordedEventHandler: Spec<BillingRefundRecordedEventHandler, 'singleton'>;
  merchantSettlementCreatedEventHandler: Spec<MerchantSettlementCreatedEventHandler, 'singleton'>;
  getBrandBillingHandler: WithRequirements<Spec<GetBrandBillingQueryHandler, 'scoped'>, 'request'>;
  refundOrderHandler: WithRequirements<Spec<RefundOrderCommandHandler, 'scoped'>, 'request'>;
  settleMerchantHandler: WithRequirements<Spec<SettleMerchantCommandHandler, 'scoped'>, 'request'>;
  billingController: WithRequirements<Spec<BillingController, 'scoped'>, 'log' | 'request'>;
};

export const billingModule = defineBoundedContext<BillingProvides>({
  name: 'Billing',
  module: (container) =>
    container
      .registerClass(
        BILLING_TOKENS.LOOKUP_ADAPTER,
        BillingLookupAdapter,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(BILLING_TOKENS.GATEWAY, DeterministicMockGateway, [], 'singleton')
      .registerClass(BILLING_TOKENS.CARD_TERMINAL, MockCardTerminalAdapter, [], 'singleton')
      .registerClass(
        BILLING_TOKENS.RECORD_FINANCIALS_HANDLER,
        RecordOrderFinancialsCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          BILLING_TOKENS.LOOKUP_ADAPTER,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.ORDER_FINANCIALS_EVENT_HANDLER,
        OrderSettlementFinancialsRequestedEventHandler,
        [
          CORE_TOKENS.UOW,
          BILLING_TOKENS.RECORD_FINANCIALS_HANDLER,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.LOYALTY_OFFSET_EVENT_HANDLER,
        MerchantLoyaltyOffsetAppliedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.SETTLEMENT_RECORDED_EVENT_HANDLER,
        BillingSettlementRecordedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.REFUND_RECORDED_EVENT_HANDLER,
        BillingRefundRecordedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.SETTLEMENT_CREATED_EVENT_HANDLER,
        MerchantSettlementCreatedEventHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
        ],
        'singleton',
      )
      .registerClass(
        BILLING_TOKENS.GET_BRAND_BILLING_HANDLER,
        GetBrandBillingQueryHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.REFUND_ORDER_HANDLER,
        RefundOrderCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          BILLING_TOKENS.LOOKUP_ADAPTER,
          BILLING_TOKENS.GATEWAY,
          CORE_TOKENS.REDIS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BILLING_TOKENS.SETTLE_MERCHANT_HANDLER,
        SettleMerchantCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          BILLING_TOKENS.LOOKUP_ADAPTER,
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
    commandBus.register('RecordOrderFinancials', c.get(BILLING_TOKENS.RECORD_FINANCIALS_HANDLER));
    commandBus.register('RefundOrder', c.get(BILLING_TOKENS.REFUND_ORDER_HANDLER), {
      requiredPermission: 'orders:settle',
    });
    commandBus.register('SettleMerchant', c.get(BILLING_TOKENS.SETTLE_MERCHANT_HANDLER), {
      requiredPermission: 'ledger:read',
      elevatedPermission: 'platform:support:billing-settle',
    });
  },
  queries: (c, queryBus) => {
    queryBus.register('GetBrandBilling', c.get(BILLING_TOKENS.GET_BRAND_BILLING_HANDLER), {
      requiredPermission: 'ledger:read',
    });
  },
  subscribers: (scope, bus) => {
    const orderFinancials = scope.get(BILLING_TOKENS.ORDER_FINANCIALS_EVENT_HANDLER);
    const loyaltyOffset = scope.get(BILLING_TOKENS.LOYALTY_OFFSET_EVENT_HANDLER);
    const settlementRecorded = scope.get(BILLING_TOKENS.SETTLEMENT_RECORDED_EVENT_HANDLER);
    const refundRecorded = scope.get(BILLING_TOKENS.REFUND_RECORDED_EVENT_HANDLER);
    const settlementCreated = scope.get(BILLING_TOKENS.SETTLEMENT_CREATED_EVENT_HANDLER);

    bus.subscribe('OrderSettlementFinancialsRequested', (event) =>
      orderFinancials.execute(event as DomainEvent<OrderSettlementFinancialsRequestedPayload>),
    );
    bus.subscribe('MerchantLoyaltyOffsetApplied', (event) =>
      loyaltyOffset.execute(event as DomainEvent<MerchantLoyaltyOffsetAppliedPayload>),
    );
    bus.subscribe('BillingSettlementRecorded', (event) =>
      settlementRecorded.execute(event as DomainEvent<BillingSettlementRecordedPayload>),
    );
    bus.subscribe('BillingRefundRecorded', (event) =>
      refundRecorded.execute(event as DomainEvent<BillingRefundRecordedPayload>),
    );
    bus.subscribe('MerchantSettlementCreated', (event) =>
      settlementCreated.execute(event as DomainEvent<MerchantSettlementCreatedPayload>),
    );
  },
  routes: () => [
    {
      basePath: '/api/billing',
      router: billingRoutes,
    },
  ],
});
