import type { KdsRoutingTarget } from '@foodapp/db';
import Decimal from 'decimal.js';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { allocateLineVatWithRemainder, formatMoney, money, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { Visitable } from '@/core/patterns/visitor';
import type {
  KitchenTicketRequestedPayload,
  OrderCancelledOrRejectedPayload,
  OrderChannel,
  OrderItemModifierSnapshot,
  OrderLineSnapshot,
  OrderLoyaltyScope,
  OrderPaymentMode,
  OrderPlacedPayload,
  OrderSettledPayload,
  OrderStateMachineCode,
  OrderStatus,
  OrderTransitionedPayload,
} from '@/orders/domain/order-events';
import { resolveOrderStateMachine } from '@/orders/domain/order-state-machines';
import type { OrderVisitor } from '@/orders/domain/order-visitor';

export interface HydratedCartLineInput {
  readonly lineId: string;
  readonly menuItemId: string;
  readonly itemName: string;
  readonly quantity: number;
  readonly unitPrice: Decimal;
  readonly vatRatePercent: Decimal;
  readonly allergenFlags: readonly string[];
  readonly kdsTarget: KdsRoutingTarget;
  readonly modifiers: readonly {
    readonly modifierId: string;
    readonly name: string;
    readonly extraPrice: Decimal;
  }[];
}

export interface OrderAggregateState {
  branchId: string;
  brandId: string;
  currencyCode: string;
  customerId?: string;
  diningTableId?: string;
  orderSource: OrderChannel;
  status: OrderStatus;
  stateMachineCode: OrderStateMachineCode;
  paymentMethod: OrderPaymentMode;
  isPaid: boolean;
  gatewayReference?: string;
  idempotencyKey?: string;
  posTerminalId?: string;
  posReceiptNumber?: string;
  occurredAt: string;
  syncedAt?: string;
  items: OrderLineSnapshot[];
  subtotal: string;
  vatTotal: string;
  deliveryFee: string;
  tipAmount: string;
  loyaltyPointsHeld: number;
  loyaltyWalletScope?: OrderLoyaltyScope;
  loyaltyDiscount: string;
  totalAmount: string;
  allowLoyaltyEarn: boolean;
  allowLoyaltyRedeem: boolean;
  deliveryProviderCode?: string;
  externalDeliveryId?: string;
  providerPayloadSnapshot?: Record<string, unknown>;
}

const INITIAL_ORDER_STATE: OrderAggregateState = {
  branchId: '',
  brandId: '',
  currencyCode: '',
  orderSource: 'DINE_IN',
  status: 'PLACED',
  stateMachineCode: 'STANDARD_BRANCH',
  paymentMethod: 'CARD_TERMINAL',
  isPaid: false,
  occurredAt: new Date(0).toISOString(),
  items: [],
  subtotal: '0.00',
  vatTotal: '0.00',
  deliveryFee: '0.00',
  tipAmount: '0.00',
  loyaltyPointsHeld: 0,
  loyaltyDiscount: '0.00',
  totalAmount: '0.00',
  allowLoyaltyEarn: true,
  allowLoyaltyRedeem: true,
};

// Computes authoritative line prices, proportional promo VAT allocation, and final order totals
export function computeAuthoritativeLineSnapshots(params: {
  readonly lines: readonly HydratedCartLineInput[];
  readonly promoDiscount?: Decimal;
  readonly deliveryFee?: Decimal;
  readonly loyaltyDiscount?: Decimal;
}): {
  readonly items: OrderLineSnapshot[];
  readonly subtotal: Decimal;
  readonly vatTotal: Decimal;
  readonly deliveryFee: Decimal;
  readonly loyaltyDiscount: Decimal;
  readonly totalAmount: Decimal;
} {
  const preDiscountLines = params.lines.map((line) => {
    const modSum = line.modifiers.reduce(
      (acc, m) => acc.plus(roundMoney(m.extraPrice)),
      new Decimal(0),
    );
    const unitWithMods = roundMoney(line.unitPrice.plus(modSum));
    const lineNet = roundMoney(unitWithMods.mul(line.quantity));
    return {
      raw: line,
      lineNet,
    };
  });

  const grossFoodNet = roundMoney(
    preDiscountLines.reduce((acc, l) => acc.plus(l.lineNet), new Decimal(0)),
  );
  const promoDiscount = roundMoney(
    Decimal.min(grossFoodNet, Decimal.max(0, params.promoDiscount ?? new Decimal(0))),
  );

  // Allocate promo discount proportionally across lines so mixed 0%/20% VAT rates stay exact
  let remainingDiscount = promoDiscount;
  const discountedLines = preDiscountLines.map((entry, idx) => {
    if (promoDiscount.isZero() || grossFoodNet.isZero()) {
      return {
        raw: entry.raw,
        lineNet: entry.lineNet,
        netAfterPromo: entry.lineNet,
      };
    }
    if (idx === preDiscountLines.length - 1) {
      return {
        raw: entry.raw,
        lineNet: entry.lineNet,
        netAfterPromo: roundMoney(Decimal.max(0, entry.lineNet.minus(remainingDiscount))),
      };
    }
    const share = roundMoney(promoDiscount.mul(entry.lineNet).div(grossFoodNet));
    remainingDiscount = roundMoney(remainingDiscount.minus(share));
    return {
      raw: entry.raw,
      lineNet: entry.lineNet,
      netAfterPromo: roundMoney(Decimal.max(0, entry.lineNet.minus(share))),
    };
  });

  const vatAllocated = allocateLineVatWithRemainder(
    discountedLines.map((l) => ({
      lineId: l.raw.lineId,
      netAmount: l.netAfterPromo,
      vatRatePercent: l.raw.vatRatePercent,
    })),
  );
  const vatByLineId = new Map(
    vatAllocated.lines.map((v) => [
      v.lineId,
      v,
    ]),
  );

  const items: OrderLineSnapshot[] = discountedLines.map((entry) => {
    const vatLine = vatByLineId.get(entry.raw.lineId);
    const modifiers: OrderItemModifierSnapshot[] = entry.raw.modifiers.map((m) => ({
      modifierId: m.modifierId,
      name: m.name,
      extraPrice: formatMoney(m.extraPrice),
    }));

    return {
      lineId: entry.raw.lineId,
      menuItemId: entry.raw.menuItemId,
      itemName: entry.raw.itemName,
      quantity: entry.raw.quantity,
      unitPrice: formatMoney(entry.raw.unitPrice),
      vatRatePercent: entry.raw.vatRatePercent.toFixed(2),
      vatAmount: formatMoney(vatLine?.vatAmount ?? 0),
      allergenFlags: Array.from(entry.raw.allergenFlags),
      kdsTarget: entry.raw.kdsTarget,
      modifiers,
    };
  });

  const deliveryFee = roundMoney(params.deliveryFee ?? new Decimal(0));
  const preLoyaltyTotal = roundMoney(
    vatAllocated.totalNet.plus(vatAllocated.totalVat).plus(deliveryFee),
  );
  const loyaltyDiscount = roundMoney(
    Decimal.min(preLoyaltyTotal, Decimal.max(0, params.loyaltyDiscount ?? new Decimal(0))),
  );
  const totalAmount = roundMoney(preLoyaltyTotal.minus(loyaltyDiscount));

  return {
    items,
    subtotal: vatAllocated.totalNet,
    vatTotal: vatAllocated.totalVat,
    deliveryFee,
    loyaltyDiscount,
    totalAmount,
  };
}

// Event-sourced Aggregate Root governing order lifecycle, KDS ticket routing, and bill settlement
export class OrderAggregate
  extends AggregateRoot<OrderAggregateState>
  implements Visitable<OrderVisitor<unknown>, unknown>
{
  private constructor(
    id: string,
    state: OrderAggregateState = structuredClone(INITIAL_ORDER_STATE),
  ) {
    super(id, 'OrderAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): OrderAggregate {
    return new OrderAggregate(id);
  }

  public static fromSnapshot(
    id: string,
    state: OrderAggregateState,
    version: number,
  ): OrderAggregate {
    const agg = new OrderAggregate(id, structuredClone(state));
    agg._version = version;
    return agg;
  }

  // Domain factory: validates order lines, computes authoritative VAT snapshots, and raises OrderPlaced
  public static createOrder(
    id: string,
    params: {
      readonly branchId: string;
      readonly brandId: string;
      readonly currencyCode: string;
      readonly customerId?: string;
      readonly diningTableId?: string;
      readonly orderSource: OrderChannel;
      readonly stateMachineCode: OrderStateMachineCode;
      readonly paymentMethod: OrderPaymentMode;
      readonly requiresOnlineCapture: boolean;
      readonly idempotencyKey?: string;
      readonly posTerminalId?: string;
      readonly posReceiptNumber?: string;
      readonly occurredAt?: Date;
      readonly syncedAt?: Date;
      readonly lines: readonly HydratedCartLineInput[];
      readonly promoDiscount?: Decimal;
      readonly deliveryFee?: Decimal;
      readonly loyaltyPointsHeld?: number;
      readonly loyaltyWalletScope?: OrderLoyaltyScope;
      readonly loyaltyDiscount?: Decimal;
      readonly allowLoyaltyEarn?: boolean;
      readonly allowLoyaltyRedeem?: boolean;
    },
    metadata: EventMetadata,
  ): Result<OrderAggregate> {
    if (params.lines.length === 0) {
      return err(new DomainError('EMPTY_ORDER', 'Cannot create an order with zero items.', 400));
    }
    for (const line of params.lines) {
      if (line.quantity <= 0 || !Number.isInteger(line.quantity)) {
        return err(
          new DomainError('INVALID_QUANTITY', 'Item quantity must be a positive integer.', 400),
        );
      }
    }

    const totals = computeAuthoritativeLineSnapshots({
      lines: params.lines,
      promoDiscount: params.promoDiscount,
      deliveryFee: params.deliveryFee,
      loyaltyDiscount: params.loyaltyDiscount,
    });

    const initialStatus: OrderStatus = params.requiresOnlineCapture ? 'PENDING_PAYMENT' : 'PLACED';
    const order = new OrderAggregate(id);
    order.raiseEvent<OrderPlacedPayload>(
      'OrderPlaced',
      {
        orderId: id,
        branchId: params.branchId,
        brandId: params.brandId,
        currencyCode: params.currencyCode,
        customerId: params.customerId,
        diningTableId: params.diningTableId,
        orderSource: params.orderSource,
        initialStatus,
        stateMachineCode: params.stateMachineCode,
        paymentMethod: params.paymentMethod,
        idempotencyKey: params.idempotencyKey,
        posTerminalId: params.posTerminalId,
        posReceiptNumber: params.posReceiptNumber,
        occurredAt: (params.occurredAt ?? new Date()).toISOString(),
        syncedAt: params.syncedAt?.toISOString(),
        items: totals.items,
        subtotal: formatMoney(totals.subtotal),
        vatTotal: formatMoney(totals.vatTotal),
        deliveryFee: formatMoney(totals.deliveryFee),
        loyaltyPointsHeld: params.loyaltyPointsHeld ?? 0,
        loyaltyWalletScope: params.loyaltyWalletScope,
        loyaltyDiscount: formatMoney(totals.loyaltyDiscount),
        totalAmount: formatMoney(totals.totalAmount),
        allowLoyaltyEarn: params.allowLoyaltyEarn ?? true,
        allowLoyaltyRedeem: params.allowLoyaltyRedeem ?? true,
      },
      metadata,
    );

    if (initialStatus === 'PLACED') {
      order.emitKdsTickets(metadata);
    }

    return ok(order);
  }

  private emitKdsTickets(metadata: EventMetadata): void {
    const grouped: Record<KdsRoutingTarget, OrderLineSnapshot[]> = {
      KITCHEN_SCREEN: [],
      BAR_PRINTER: [],
      PASTRY_STATION: [],
    };
    for (const item of this.state.items) {
      grouped[item.kdsTarget].push(item);
    }

    this.raiseEvent<KitchenTicketRequestedPayload>(
      'KitchenTicketRequested',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        diningTableId: this.state.diningTableId,
        ticketsByStation: grouped,
      },
      metadata,
    );
  }

  public confirmOnlinePaymentCaptured(
    gatewayReference: string,
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.status !== 'PENDING_PAYMENT') {
      return err(
        new DomainError(
          'INVALID_ORDER_TRANSITION',
          `Cannot capture payment while order is in status ${this.state.status}.`,
          409,
        ),
      );
    }

    this.raiseEvent<OrderTransitionedPayload>(
      'OrderTransitioned',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        brandId: this.state.brandId,
        customerId: this.state.customerId,
        fromStatus: 'PENDING_PAYMENT',
        toStatus: 'PLACED',
        reason: 'Online gateway payment captured',
      },
      metadata,
    );

    this.emitKdsTickets(metadata);

    this.raiseEvent<OrderSettledPayload>(
      'OrderSettled',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        brandId: this.state.brandId,
        currencyCode: this.state.currencyCode,
        customerId: this.state.customerId,
        paymentMethod: this.state.paymentMethod,
        gatewayReference,
        subtotal: this.state.subtotal,
        vatTotal: this.state.vatTotal,
        deliveryFee: this.state.deliveryFee,
        tipAmount: '0.00',
        loyaltyDiscount: this.state.loyaltyDiscount,
        finalTotal: this.state.totalAmount,
        allowLoyaltyEarn: this.state.allowLoyaltyEarn,
      },
      metadata,
    );

    return ok(undefined);
  }

  public transitionTo(
    toStatus: OrderStatus,
    options: {
      readonly expectedRowVersion?: number;
      readonly reason?: string;
      readonly deliveryProviderCode?: string;
      readonly externalDeliveryId?: string;
      readonly providerPayloadSnapshot?: Record<string, unknown>;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (options.expectedRowVersion !== undefined && this._version !== options.expectedRowVersion) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          `Order version mismatch: expected ${options.expectedRowVersion}, actual ${this._version}.`,
          409,
        ),
      );
    }

    if (toStatus === 'CANCELLED' || toStatus === 'REJECTED') {
      return this.cancelOrReject(toStatus, options.reason ?? 'Cancelled by actor', metadata);
    }

    const machine = resolveOrderStateMachine(this.state.stateMachineCode);
    const valid = machine.validateTransition(this.state.status, toStatus);
    if (!valid.ok) return valid;

    this.raiseEvent<OrderTransitionedPayload>(
      'OrderTransitioned',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        brandId: this.state.brandId,
        customerId: this.state.customerId,
        fromStatus: this.state.status,
        toStatus,
        reason: options.reason,
        deliveryProviderCode: options.deliveryProviderCode,
        externalDeliveryId: options.externalDeliveryId,
        providerPayloadSnapshot: options.providerPayloadSnapshot,
      },
      metadata,
    );

    return ok(undefined);
  }

  public settleBill(
    params: {
      readonly paymentMethod: OrderPaymentMode;
      readonly tipAmount?: Decimal;
      readonly gatewayReference?: string;
      readonly expectedRowVersion?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (params.expectedRowVersion !== undefined && this._version !== params.expectedRowVersion) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          `Order version mismatch: expected ${params.expectedRowVersion}, actual ${this._version}.`,
          409,
        ),
      );
    }

    if (this.state.isPaid) {
      return err(new DomainError('ALREADY_SETTLED', 'Order bill has already been settled.', 400));
    }

    if (this.state.status === 'CANCELLED' || this.state.status === 'REJECTED') {
      return err(
        new DomainError(
          'ORDER_TERMINAL_STATE',
          `Cannot settle order in ${this.state.status} status.`,
          409,
        ),
      );
    }

    const cleanTip = roundMoney(Decimal.max(0, params.tipAmount ?? new Decimal(0)));
    const finalTotal = roundMoney(money(this.state.totalAmount).plus(cleanTip));

    if (this.state.status !== 'COMPLETED') {
      this.raiseEvent<OrderTransitionedPayload>(
        'OrderTransitioned',
        {
          orderId: this.id,
          branchId: this.state.branchId,
          brandId: this.state.brandId,
          customerId: this.state.customerId,
          fromStatus: this.state.status,
          toStatus: 'COMPLETED',
          reason: 'Bill settled',
        },
        metadata,
      );
    }

    this.raiseEvent<OrderSettledPayload>(
      'OrderSettled',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        brandId: this.state.brandId,
        currencyCode: this.state.currencyCode,
        customerId: this.state.customerId,
        paymentMethod: params.paymentMethod,
        gatewayReference: params.gatewayReference,
        subtotal: this.state.subtotal,
        vatTotal: this.state.vatTotal,
        deliveryFee: this.state.deliveryFee,
        tipAmount: formatMoney(cleanTip),
        loyaltyDiscount: this.state.loyaltyDiscount,
        finalTotal: formatMoney(finalTotal),
        allowLoyaltyEarn: this.state.allowLoyaltyEarn,
      },
      metadata,
    );
    return ok(undefined);
  }

  public cancelOrReject(
    terminalStatus: 'CANCELLED' | 'REJECTED',
    reason: string,
    metadata: EventMetadata,
  ): Result<void> {
    const machine = resolveOrderStateMachine(this.state.stateMachineCode);
    const valid = machine.validateTransition(this.state.status, terminalStatus);
    if (!valid.ok) return valid;

    this.raiseEvent<OrderCancelledOrRejectedPayload>(
      'OrderCancelledOrRejected',
      {
        orderId: this.id,
        branchId: this.state.branchId,
        brandId: this.state.brandId,
        customerId: this.state.customerId,
        terminalStatus,
        reason,
        wasPaid: this.state.isPaid,
        refundAmount: this.state.isPaid ? this.state.totalAmount : '0.00',
      },
      metadata,
    );

    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'OrderPlaced': {
        const p = event.payload as OrderPlacedPayload;
        this.state.branchId = p.branchId;
        this.state.brandId = p.brandId;
        this.state.currencyCode = p.currencyCode;
        this.state.customerId = p.customerId;
        this.state.diningTableId = p.diningTableId;
        this.state.orderSource = p.orderSource;
        this.state.status = p.initialStatus;
        this.state.stateMachineCode = p.stateMachineCode;
        this.state.paymentMethod = p.paymentMethod;
        this.state.idempotencyKey = p.idempotencyKey;
        this.state.posTerminalId = p.posTerminalId;
        this.state.posReceiptNumber = p.posReceiptNumber;
        this.state.occurredAt = p.occurredAt;
        this.state.syncedAt = p.syncedAt;
        this.state.items = Array.from(p.items);
        this.state.subtotal = p.subtotal;
        this.state.vatTotal = p.vatTotal;
        this.state.deliveryFee = p.deliveryFee;
        this.state.loyaltyPointsHeld = p.loyaltyPointsHeld;
        this.state.loyaltyWalletScope = p.loyaltyWalletScope;
        this.state.loyaltyDiscount = p.loyaltyDiscount;
        this.state.totalAmount = p.totalAmount;
        this.state.allowLoyaltyEarn = p.allowLoyaltyEarn;
        this.state.allowLoyaltyRedeem = p.allowLoyaltyRedeem;
        break;
      }
      case 'OrderTransitioned': {
        const p = event.payload as OrderTransitionedPayload;
        this.state.status = p.toStatus;
        if (p.deliveryProviderCode) this.state.deliveryProviderCode = p.deliveryProviderCode;
        if (p.externalDeliveryId) this.state.externalDeliveryId = p.externalDeliveryId;
        if (p.providerPayloadSnapshot) {
          this.state.providerPayloadSnapshot = p.providerPayloadSnapshot;
        }
        break;
      }
      case 'OrderSettled': {
        const p = event.payload as OrderSettledPayload;
        this.state.paymentMethod = p.paymentMethod;
        this.state.gatewayReference = p.gatewayReference;
        this.state.tipAmount = p.tipAmount;
        this.state.totalAmount = p.finalTotal;
        this.state.isPaid = true;
        break;
      }
      case 'OrderCancelledOrRejected': {
        const p = event.payload as OrderCancelledOrRejectedPayload;
        this.state.status = p.terminalStatus;
        break;
      }
      case 'KitchenTicketRequested':
        break;
    }
  }

  public get snapshot(): Readonly<OrderAggregateState> {
    return this.state;
  }

  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  public accept<TResult>(visitor: OrderVisitor<TResult>): TResult {
    return visitor.visitOrder({
      id: this.id,
      branchId: this.state.branchId,
      diningTableId: this.state.diningTableId,
      items: this.state.items,
      subtotal: this.state.subtotal,
      vatTotal: this.state.vatTotal,
      totalAmount: this.state.totalAmount,
    });
  }
}
