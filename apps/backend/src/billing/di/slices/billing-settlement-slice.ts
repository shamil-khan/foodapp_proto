import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type AddBrandPaymentCardCommand,
  AddBrandPaymentCardCommandHandler,
} from '@/billing/application/cards/add-brand-payment-card-command-handler';
import {
  type DeleteBrandPaymentCardCommand,
  DeleteBrandPaymentCardCommandHandler,
} from '@/billing/application/cards/delete-brand-payment-card-command-handler';
import {
  type BrandSubscriptionDetailsDto,
  type GetBrandSubscriptionQuery,
  GetBrandSubscriptionQueryHandler,
} from '@/billing/application/cards/get-brand-subscription-query-handler';
import {
  type ListBrandPaymentCardsQuery,
  ListBrandPaymentCardsQueryHandler,
  type SavedBrandCardDto,
} from '@/billing/application/cards/list-brand-payment-cards-query-handler';
import {
  type SetPrimaryBrandCardCommand,
  SetPrimaryBrandCardCommandHandler,
} from '@/billing/application/cards/set-primary-brand-card-command-handler';
import { BillingRefundRecordedEventHandler } from '@/billing/application/events/billing-refund-recorded-event-handler';
import { BillingSettlementRecordedEventHandler } from '@/billing/application/events/billing-settlement-recorded-event-handler';
import { BrandPaymentCardProjectedEventHandler } from '@/billing/application/events/brand-payment-card-projected-event-handler';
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
  BrandPaymentCardAddedPayload,
  BrandPaymentCardDeletedPayload,
  MerchantSettlementCreatedPayload,
  PrimaryBrandCardSetPayload,
} from '@/billing/domain/billing-events';
import { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import { DeterministicMockGateway } from '@/billing/infrastructure/mocks/deterministic-mock-gateway';
import { MockCardTerminalAdapter } from '@/billing/infrastructure/mocks/mock-card-terminal';
import { BillingSettlementController } from '@/billing/services/billing-settlement-controller';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    RecordOrderFinancials: CommandSpec<RecordOrderFinancialsCommand, Result<void>>;
    RefundOrder: CommandSpec<RefundOrderCommand, Result<RefundOrderResultDto>>;
    SettleMerchant: CommandSpec<SettleMerchantCommand, Result<SettleMerchantResultDto>>;
    AddBrandPaymentCard: CommandSpec<
      AddBrandPaymentCardCommand,
      Result<{
        readonly cardId: string;
      }>
    >;
    SetPrimaryBrandCard: CommandSpec<SetPrimaryBrandCardCommand, Result<void>>;
    DeleteBrandPaymentCard: CommandSpec<DeleteBrandPaymentCardCommand, Result<void>>;
  }

  interface AppQueryMap {
    GetBrandBilling: QuerySpec<GetBrandBillingQuery, BrandBillingSummaryDto>;
    GetBrandSubscription: QuerySpec<GetBrandSubscriptionQuery, BrandSubscriptionDetailsDto>;
    ListBrandPaymentCards: QuerySpec<ListBrandPaymentCardsQuery, SavedBrandCardDto[]>;
  }
}

export const BILLING_SETTLEMENT_TOKENS = {
  LOOKUP_ADAPTER: 'billingLookupAdapter',
  GATEWAY: 'paymentGateway',
  CARD_TERMINAL: 'cardTerminal',
  RECORD_FINANCIALS_HANDLER: 'recordOrderFinancialsHandler',
  ORDER_FINANCIALS_EVENT_HANDLER: 'orderSettlementFinancialsRequestedEventHandler',
  LOYALTY_OFFSET_EVENT_HANDLER: 'merchantLoyaltyOffsetAppliedEventHandler',
  SETTLEMENT_RECORDED_EVENT_HANDLER: 'billingSettlementRecordedEventHandler',
  REFUND_RECORDED_EVENT_HANDLER: 'billingRefundRecordedEventHandler',
  PAYMENT_CARD_PROJECTED_EVENT_HANDLER: 'brandPaymentCardProjectedEventHandler',
  SETTLEMENT_CREATED_EVENT_HANDLER: 'merchantSettlementCreatedEventHandler',
  GET_BRAND_BILLING_HANDLER: 'getBrandBillingHandler',
  REFUND_ORDER_HANDLER: 'refundOrderHandler',
  SETTLE_MERCHANT_HANDLER: 'settleMerchantHandler',
  GET_SUBSCRIPTION_HANDLER: 'getBrandSubscriptionHandler',
  LIST_CARDS_HANDLER: 'listBrandPaymentCardsHandler',
  ADD_CARD_HANDLER: 'addBrandPaymentCardHandler',
  SET_PRIMARY_CARD_HANDLER: 'setPrimaryBrandCardHandler',
  DELETE_CARD_HANDLER: 'deleteBrandPaymentCardHandler',
  CONTROLLER: 'billingSettlementController',
} as const;

export type BillingSettlementProvides = {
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
  brandPaymentCardProjectedEventHandler: Spec<BrandPaymentCardProjectedEventHandler, 'singleton'>;
  merchantSettlementCreatedEventHandler: Spec<MerchantSettlementCreatedEventHandler, 'singleton'>;
  getBrandBillingHandler: WithRequirements<Spec<GetBrandBillingQueryHandler, 'scoped'>, 'request'>;
  refundOrderHandler: WithRequirements<Spec<RefundOrderCommandHandler, 'scoped'>, 'request'>;
  settleMerchantHandler: WithRequirements<Spec<SettleMerchantCommandHandler, 'scoped'>, 'request'>;
  getBrandSubscriptionHandler: WithRequirements<
    Spec<GetBrandSubscriptionQueryHandler, 'scoped'>,
    'request'
  >;
  listBrandPaymentCardsHandler: WithRequirements<
    Spec<ListBrandPaymentCardsQueryHandler, 'scoped'>,
    'request'
  >;
  addBrandPaymentCardHandler: WithRequirements<
    Spec<AddBrandPaymentCardCommandHandler, 'scoped'>,
    'request'
  >;
  setPrimaryBrandCardHandler: WithRequirements<
    Spec<SetPrimaryBrandCardCommandHandler, 'scoped'>,
    'request'
  >;
  deleteBrandPaymentCardHandler: WithRequirements<
    Spec<DeleteBrandPaymentCardCommandHandler, 'scoped'>,
    'request'
  >;
  billingSettlementController: Spec<BillingSettlementController, 'singleton'>;
};

// Registers double-entry ledger, gateway adapters, refunds, and merchant settlement handlers
export function registerBillingSettlementBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & BillingSettlementProvides> {
  return container
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
      BillingLookupAdapter,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(BILLING_SETTLEMENT_TOKENS.GATEWAY, DeterministicMockGateway, [], 'singleton')
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.CARD_TERMINAL,
      MockCardTerminalAdapter,
      [],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.RECORD_FINANCIALS_HANDLER,
      RecordOrderFinancialsCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.ORDER_FINANCIALS_EVENT_HANDLER,
      OrderSettlementFinancialsRequestedEventHandler,
      [
        CORE_TOKENS.UOW,
        BILLING_SETTLEMENT_TOKENS.RECORD_FINANCIALS_HANDLER,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.LOYALTY_OFFSET_EVENT_HANDLER,
      MerchantLoyaltyOffsetAppliedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.SETTLEMENT_RECORDED_EVENT_HANDLER,
      BillingSettlementRecordedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.REFUND_RECORDED_EVENT_HANDLER,
      BillingRefundRecordedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.PAYMENT_CARD_PROJECTED_EVENT_HANDLER,
      BrandPaymentCardProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.SETTLEMENT_CREATED_EVENT_HANDLER,
      MerchantSettlementCreatedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.GET_BRAND_BILLING_HANDLER,
      GetBrandBillingQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.REFUND_ORDER_HANDLER,
      RefundOrderCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        BILLING_SETTLEMENT_TOKENS.GATEWAY,
        CORE_TOKENS.REDIS,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.SETTLE_MERCHANT_HANDLER,
      SettleMerchantCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.GET_SUBSCRIPTION_HANDLER,
      GetBrandSubscriptionQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.LIST_CARDS_HANDLER,
      ListBrandPaymentCardsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.ADD_CARD_HANDLER,
      AddBrandPaymentCardCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.SET_PRIMARY_CARD_HANDLER,
      SetPrimaryBrandCardCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.DELETE_CARD_HANDLER,
      DeleteBrandPaymentCardCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SETTLEMENT_TOKENS.CONTROLLER,
      BillingSettlementController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
      ],
      'singleton',
    );
}

export function registerBillingSettlementCommands(
  c: ContextResolver<InferContextResolved<BillingSettlementProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'RecordOrderFinancials',
    c.get(BILLING_SETTLEMENT_TOKENS.RECORD_FINANCIALS_HANDLER),
  );
  commandBus.register('RefundOrder', c.get(BILLING_SETTLEMENT_TOKENS.REFUND_ORDER_HANDLER), {
    requiredPermission: 'orders:refund:create',
  });
  commandBus.register('SettleMerchant', c.get(BILLING_SETTLEMENT_TOKENS.SETTLE_MERCHANT_HANDLER), {
    requiredPermission: 'ledger:entry:read',
    elevatedPermission: 'platform:support:billing-settle',
  });
  commandBus.register('AddBrandPaymentCard', c.get(BILLING_SETTLEMENT_TOKENS.ADD_CARD_HANDLER), {
    requiredPermission: 'ledger:saved-card:manage',
  });
  commandBus.register(
    'SetPrimaryBrandCard',
    c.get(BILLING_SETTLEMENT_TOKENS.SET_PRIMARY_CARD_HANDLER),
    {
      requiredPermission: 'ledger:saved-card:manage',
    },
  );
  commandBus.register(
    'DeleteBrandPaymentCard',
    c.get(BILLING_SETTLEMENT_TOKENS.DELETE_CARD_HANDLER),
    {
      requiredPermission: 'ledger:saved-card:manage',
    },
  );
}

export function registerBillingSettlementQueries(
  c: ContextResolver<InferContextResolved<BillingSettlementProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('GetBrandBilling', c.get(BILLING_SETTLEMENT_TOKENS.GET_BRAND_BILLING_HANDLER), {
    requiredPermission: 'ledger:entry:read',
  });
  queryBus.register(
    'GetBrandSubscription',
    c.get(BILLING_SETTLEMENT_TOKENS.GET_SUBSCRIPTION_HANDLER),
    {
      requiredPermission: 'ledger:entry:read',
    },
  );
  queryBus.register('ListBrandPaymentCards', c.get(BILLING_SETTLEMENT_TOKENS.LIST_CARDS_HANDLER), {
    requiredPermission: 'ledger:saved-card:read',
  });
}

export function registerBillingSettlementSubscribers(
  scope: ContextResolver<InferContextResolved<BillingSettlementProvides>>,
  bus: EventBus,
): void {
  const orderFinancials = scope.get(BILLING_SETTLEMENT_TOKENS.ORDER_FINANCIALS_EVENT_HANDLER);
  const loyaltyOffset = scope.get(BILLING_SETTLEMENT_TOKENS.LOYALTY_OFFSET_EVENT_HANDLER);
  const settlementRecorded = scope.get(BILLING_SETTLEMENT_TOKENS.SETTLEMENT_RECORDED_EVENT_HANDLER);
  const refundRecorded = scope.get(BILLING_SETTLEMENT_TOKENS.REFUND_RECORDED_EVENT_HANDLER);
  const settlementCreated = scope.get(BILLING_SETTLEMENT_TOKENS.SETTLEMENT_CREATED_EVENT_HANDLER);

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
  const cardProjector = scope.get(BILLING_SETTLEMENT_TOKENS.PAYMENT_CARD_PROJECTED_EVENT_HANDLER);
  bus.subscribe('MerchantSettlementCreated', (event) =>
    settlementCreated.execute(event as DomainEvent<MerchantSettlementCreatedPayload>),
  );
  bus.subscribe('BrandPaymentCardAdded', (event) =>
    cardProjector.execute(event as DomainEvent<BrandPaymentCardAddedPayload>),
  );
  bus.subscribe('PrimaryBrandCardSet', (event) =>
    cardProjector.execute(event as DomainEvent<PrimaryBrandCardSetPayload>),
  );
  bus.subscribe('BrandPaymentCardDeleted', (event) =>
    cardProjector.execute(event as DomainEvent<BrandPaymentCardDeletedPayload>),
  );
}
