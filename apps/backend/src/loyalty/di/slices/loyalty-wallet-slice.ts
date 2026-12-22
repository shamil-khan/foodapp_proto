import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import { PointsAccruedPendingEventHandler } from '@/loyalty/application/events/points-accrued-pending-event-handler';
import { PointsHeldEventHandler } from '@/loyalty/application/events/points-held-event-handler';
import { PointsRedeemedEventHandler } from '@/loyalty/application/events/points-redeemed-event-handler';
import { PointsReleasedEventHandler } from '@/loyalty/application/events/points-released-event-handler';
import {
  BillingSettlementRecordedLoyaltyEventHandler,
  type BillingSettlementRecordedLoyaltyPayload,
} from '@/loyalty/application/wallet/billing-settlement-recorded-loyalty-event-handler';
import {
  type CustomerLoyaltySummaryDto,
  type GetCustomerLoyaltyQuery,
  GetCustomerLoyaltyQueryHandler,
} from '@/loyalty/application/wallet/get-customer-loyalty-query-handler';
import {
  type HeldPointsQuoteDto,
  type HoldCheckoutPointsCommand,
  HoldCheckoutPointsCommandHandler,
} from '@/loyalty/application/wallet/hold-checkout-points-command-handler';
import {
  LoyaltyHoldRequestedEventHandler,
  type LoyaltyHoldRequestedPayload,
} from '@/loyalty/application/wallet/loyalty-hold-requested-event-handler';
import {
  MerchantLoyaltyOffsetRequestedEventHandler,
  type MerchantLoyaltyOffsetRequestedPayload,
} from '@/loyalty/application/wallet/merchant-loyalty-offset-requested-event-handler';
import {
  OrderCancelledOrRejectedLoyaltyEventHandler,
  type OrderCancelledOrRejectedLoyaltyPayload,
} from '@/loyalty/application/wallet/order-cancelled-or-rejected-loyalty-event-handler';
import {
  type RedeemMerchantPointsForFeeOffsetCommand,
  RedeemMerchantPointsForFeeOffsetCommandHandler,
  type RedeemMerchantPointsOffsetResultDto,
} from '@/loyalty/application/wallet/redeem-merchant-points-offset-command-handler';
import {
  type ReleaseCheckoutHoldCommand,
  ReleaseCheckoutHoldCommandHandler,
} from '@/loyalty/application/wallet/release-checkout-hold-command-handler';
import {
  type SettleOrderLoyaltyCommand,
  SettleOrderLoyaltyCommandHandler,
} from '@/loyalty/application/wallet/settle-order-loyalty-command-handler';
import type {
  PointsAccruedPendingPayload,
  PointsHeldPayload,
  PointsRedeemedPayload,
  PointsReleasedPayload,
} from '@/loyalty/domain/loyalty-events';
import { LoyaltyLookupAdapter } from '@/loyalty/infrastructure/loyalty-lookup-adapter';
import { LoyaltyController } from '@/loyalty/services/loyalty-controller';

// Type-safe CQRS contract declarations for loyalty wallet commands and balance queries
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    HoldCheckoutPoints: CommandSpec<HoldCheckoutPointsCommand, Result<HeldPointsQuoteDto>>;
    ReleaseCheckoutHold: CommandSpec<ReleaseCheckoutHoldCommand, Result<void>>;
    SettleOrderLoyalty: CommandSpec<SettleOrderLoyaltyCommand, Result<void>>;
    RedeemMerchantPointsForFeeOffset: CommandSpec<
      RedeemMerchantPointsForFeeOffsetCommand,
      Result<RedeemMerchantPointsOffsetResultDto>
    >;
  }

  interface AppQueryMap {
    GetCustomerLoyalty: QuerySpec<GetCustomerLoyaltyQuery, CustomerLoyaltySummaryDto>;
  }
}

export const LOYALTY_WALLET_TOKENS = {
  LOOKUP_ADAPTER: 'loyaltyLookupAdapter',
  HOLD_CHECKOUT_POINTS_HANDLER: 'holdCheckoutPointsCommandHandler',
  RELEASE_CHECKOUT_HOLD_HANDLER: 'releaseCheckoutHoldCommandHandler',
  SETTLE_ORDER_LOYALTY_HANDLER: 'settleOrderLoyaltyCommandHandler',
  REDEEM_MERCHANT_OFFSET_HANDLER: 'redeemMerchantPointsForFeeOffsetCommandHandler',
  POINTS_HELD_EVENT_HANDLER: 'pointsHeldEventHandler',
  POINTS_REDEEMED_EVENT_HANDLER: 'pointsRedeemedEventHandler',
  POINTS_RELEASED_EVENT_HANDLER: 'pointsReleasedEventHandler',
  POINTS_ACCRUED_PENDING_EVENT_HANDLER: 'pointsAccruedPendingEventHandler',
  HOLD_REQUESTED_HANDLER: 'loyaltyHoldRequestedEventHandler',
  BILLING_SETTLEMENT_HANDLER: 'billingSettlementRecordedLoyaltyEventHandler',
  ORDER_CANCELLED_HANDLER: 'orderCancelledOrRejectedLoyaltyEventHandler',
  MERCHANT_OFFSET_HANDLER: 'merchantLoyaltyOffsetRequestedEventHandler',
  GET_CUSTOMER_LOYALTY_HANDLER: 'getCustomerLoyaltyQueryHandler',
  CONTROLLER: 'loyaltyController',
} as const;

export type LoyaltyWalletProvides = {
  loyaltyLookupAdapter: Spec<LoyaltyLookupAdapter, 'singleton'>;
  holdCheckoutPointsCommandHandler: Spec<HoldCheckoutPointsCommandHandler, 'singleton'>;
  releaseCheckoutHoldCommandHandler: Spec<ReleaseCheckoutHoldCommandHandler, 'singleton'>;
  settleOrderLoyaltyCommandHandler: Spec<SettleOrderLoyaltyCommandHandler, 'singleton'>;
  redeemMerchantPointsForFeeOffsetCommandHandler: Spec<
    RedeemMerchantPointsForFeeOffsetCommandHandler,
    'singleton'
  >;
  pointsHeldEventHandler: Spec<PointsHeldEventHandler, 'singleton'>;
  pointsRedeemedEventHandler: Spec<PointsRedeemedEventHandler, 'singleton'>;
  pointsReleasedEventHandler: Spec<PointsReleasedEventHandler, 'singleton'>;
  pointsAccruedPendingEventHandler: Spec<PointsAccruedPendingEventHandler, 'singleton'>;
  loyaltyHoldRequestedEventHandler: Spec<LoyaltyHoldRequestedEventHandler, 'singleton'>;
  billingSettlementRecordedLoyaltyEventHandler: Spec<
    BillingSettlementRecordedLoyaltyEventHandler,
    'singleton'
  >;
  orderCancelledOrRejectedLoyaltyEventHandler: Spec<
    OrderCancelledOrRejectedLoyaltyEventHandler,
    'singleton'
  >;
  merchantLoyaltyOffsetRequestedEventHandler: Spec<
    MerchantLoyaltyOffsetRequestedEventHandler,
    'singleton'
  >;
  getCustomerLoyaltyQueryHandler: WithRequirements<
    Spec<GetCustomerLoyaltyQueryHandler, 'scoped'>,
    'request'
  >;
  loyaltyController: WithRequirements<Spec<LoyaltyController, 'scoped'>, 'log' | 'request'>;
};

// Registers LoyaltyLookupAdapter, wallet CommandHandlers, read-model projectors, integration EventHandlers, and LoyaltyController
export function registerLoyaltyWalletBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & LoyaltyWalletProvides> {
  return container
    .registerClass(
      LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
      LoyaltyLookupAdapter,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.HOLD_CHECKOUT_POINTS_HANDLER,
      HoldCheckoutPointsCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.RELEASE_CHECKOUT_HOLD_HANDLER,
      ReleaseCheckoutHoldCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.SETTLE_ORDER_LOYALTY_HANDLER,
      SettleOrderLoyaltyCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.REDEEM_MERCHANT_OFFSET_HANDLER,
      RedeemMerchantPointsForFeeOffsetCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.POINTS_HELD_EVENT_HANDLER,
      PointsHeldEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.POINTS_REDEEMED_EVENT_HANDLER,
      PointsRedeemedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.POINTS_RELEASED_EVENT_HANDLER,
      PointsReleasedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.POINTS_ACCRUED_PENDING_EVENT_HANDLER,
      PointsAccruedPendingEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.HOLD_REQUESTED_HANDLER,
      LoyaltyHoldRequestedEventHandler,
      [
        CORE_TOKENS.UOW,
        LOYALTY_WALLET_TOKENS.HOLD_CHECKOUT_POINTS_HANDLER,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.BILLING_SETTLEMENT_HANDLER,
      BillingSettlementRecordedLoyaltyEventHandler,
      [
        CORE_TOKENS.UOW,
        LOYALTY_WALLET_TOKENS.SETTLE_ORDER_LOYALTY_HANDLER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.ORDER_CANCELLED_HANDLER,
      OrderCancelledOrRejectedLoyaltyEventHandler,
      [
        CORE_TOKENS.UOW,
        LOYALTY_WALLET_TOKENS.RELEASE_CHECKOUT_HOLD_HANDLER,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.MERCHANT_OFFSET_HANDLER,
      MerchantLoyaltyOffsetRequestedEventHandler,
      [
        CORE_TOKENS.UOW,
        LOYALTY_WALLET_TOKENS.REDEEM_MERCHANT_OFFSET_HANDLER,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.GET_CUSTOMER_LOYALTY_HANDLER,
      GetCustomerLoyaltyQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      LOYALTY_WALLET_TOKENS.CONTROLLER,
      LoyaltyController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires wallet hold, release, order settlement, and B2B offset commands onto CommandBus
export function registerLoyaltyWalletCommands(
  c: ContextResolver<InferContextResolved<LoyaltyWalletProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'HoldCheckoutPoints',
    c.get(LOYALTY_WALLET_TOKENS.HOLD_CHECKOUT_POINTS_HANDLER),
  );
  commandBus.register(
    'ReleaseCheckoutHold',
    c.get(LOYALTY_WALLET_TOKENS.RELEASE_CHECKOUT_HOLD_HANDLER),
  );
  commandBus.register(
    'SettleOrderLoyalty',
    c.get(LOYALTY_WALLET_TOKENS.SETTLE_ORDER_LOYALTY_HANDLER),
  );
  commandBus.register(
    'RedeemMerchantPointsForFeeOffset',
    c.get(LOYALTY_WALLET_TOKENS.REDEEM_MERCHANT_OFFSET_HANDLER),
  );
}

// Wires customer loyalty wallet query onto QueryBus
export function registerLoyaltyWalletQueries(
  c: ContextResolver<InferContextResolved<LoyaltyWalletProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'GetCustomerLoyalty',
    c.get(LOYALTY_WALLET_TOKENS.GET_CUSTOMER_LOYALTY_HANDLER),
    {
      requiredPermission: 'loyalty:read',
    },
  );
}

// Subscribes wallet read-model EventHandlers and cross-context integration listeners onto EventBus
export function registerLoyaltyWalletSubscribers(
  scope: ContextResolver<InferContextResolved<LoyaltyWalletProvides>>,
  bus: InMemoryEventBus,
): void {
  const pointsHeld = scope.get(LOYALTY_WALLET_TOKENS.POINTS_HELD_EVENT_HANDLER);
  const pointsRedeemed = scope.get(LOYALTY_WALLET_TOKENS.POINTS_REDEEMED_EVENT_HANDLER);
  const pointsReleased = scope.get(LOYALTY_WALLET_TOKENS.POINTS_RELEASED_EVENT_HANDLER);
  const pointsAccrued = scope.get(LOYALTY_WALLET_TOKENS.POINTS_ACCRUED_PENDING_EVENT_HANDLER);
  const holdHandler = scope.get(LOYALTY_WALLET_TOKENS.HOLD_REQUESTED_HANDLER);
  const billingSettlement = scope.get(LOYALTY_WALLET_TOKENS.BILLING_SETTLEMENT_HANDLER);
  const orderCancelled = scope.get(LOYALTY_WALLET_TOKENS.ORDER_CANCELLED_HANDLER);
  const merchantOffset = scope.get(LOYALTY_WALLET_TOKENS.MERCHANT_OFFSET_HANDLER);

  bus.subscribe('PointsHeld', (event) =>
    pointsHeld.execute(event as DomainEvent<PointsHeldPayload>),
  );
  bus.subscribe('PointsRedeemed', (event) =>
    pointsRedeemed.execute(event as DomainEvent<PointsRedeemedPayload>),
  );
  bus.subscribe('PointsReleased', (event) =>
    pointsReleased.execute(event as DomainEvent<PointsReleasedPayload>),
  );
  bus.subscribe('PointsAccruedPending', (event) =>
    pointsAccrued.execute(event as DomainEvent<PointsAccruedPendingPayload>),
  );
  bus.subscribe('LoyaltyHoldRequested', (event) =>
    holdHandler.execute(event as DomainEvent<LoyaltyHoldRequestedPayload>),
  );
  bus.subscribe('BillingSettlementRecorded', (event) =>
    billingSettlement.execute(event as DomainEvent<BillingSettlementRecordedLoyaltyPayload>),
  );
  bus.subscribe('OrderCancelledOrRejected', (event) =>
    orderCancelled.execute(event as DomainEvent<OrderCancelledOrRejectedLoyaltyPayload>),
  );
  bus.subscribe('MerchantLoyaltyOffsetRequested', (event) =>
    merchantOffset.execute(event as DomainEvent<MerchantLoyaltyOffsetRequestedPayload>),
  );
}
