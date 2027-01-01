import * as crypto from 'node:crypto';
import Decimal from 'decimal.js';
import type {
  BillingRefundRecordedPayload,
  BillingSettlementRecordedPayload,
  JournalLineSpec,
  MerchantSettlementCreatedPayload,
  PaymentChannelMode,
} from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { formatMoney, money, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface FinancialLedgerState {
  brandId: string;
  merchantPayable: string;
  cashCommissionReceivable: string;
  settledOrderIds: string[];
  refundedByOrderId: Record<string, string>;
}

const INITIAL_LEDGER_STATE: FinancialLedgerState = {
  brandId: '',
  merchantPayable: '0.00',
  cashCommissionReceivable: '0.00',
  settledOrderIds: [],
  refundedByOrderId: {},
};

export interface RecordOrderSettlementInput {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly customerId?: string;
  readonly paymentMethod: PaymentChannelMode;
  readonly gatewayReference?: string;
  readonly subtotal: Decimal;
  readonly vat: Decimal;
  readonly deliveryFee: Decimal;
  readonly loyaltyDiscount: Decimal;
  readonly commissionRatePercent: Decimal;
  readonly freeTurnoverShieldAmount?: Decimal;
  readonly settledTurnoverUsed?: Decimal;
  readonly commissionVat: Decimal;
  readonly allowLoyaltyEarn: boolean;
}

export interface RecordOrderRefundInput {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly orderGrossTotal: Decimal;
  readonly refundAmount: Decimal;
  readonly gatewayRefundReference: string;
  readonly reason: string;
}

export interface MerchantSettlementCreatedDto {
  readonly settlementId: string;
  readonly netPayout: string;
}

export interface CreateMerchantSettlementInput {
  readonly applyLoyaltyOffset?: boolean;
  readonly markPaidReference?: string;
  readonly isPayoutHeld?: boolean;
  readonly settledAt?: Date;
}

// Event-sourced double-entry ledger & merchant settlement aggregate for a brand
export class FinancialLedgerAggregate extends AggregateRoot<FinancialLedgerState> {
  private constructor(
    id: string,
    state: FinancialLedgerState = structuredClone(INITIAL_LEDGER_STATE),
  ) {
    super(id, 'FinancialLedgerAggregate', state);
  }

  public static empty(brandId: string): FinancialLedgerAggregate {
    const state = structuredClone(INITIAL_LEDGER_STATE);
    state.brandId = brandId;
    return new FinancialLedgerAggregate(brandId, state);
  }

  public static create(brandId: string): FinancialLedgerAggregate {
    return FinancialLedgerAggregate.empty(brandId);
  }

  public static fromSnapshot(id: string, state: FinancialLedgerState): FinancialLedgerAggregate {
    return new FinancialLedgerAggregate(id, state);
  }

  // Capture Memento on v1 (anchoring any v0 SQL baseline) and every 20 versions thereafter
  public override shouldTakeMemento(): boolean {
    return this._version === 1 || (this._version > 0 && this._version % 20 === 0);
  }

  public static assertBalanced(lines: readonly JournalLineSpec[]): Result<void> {
    let debits = new Decimal(0);
    let credits = new Decimal(0);
    for (const line of lines) {
      const amt = roundMoney(line.amount);
      if (amt.lt(0)) {
        return err(
          new DomainError('NEGATIVE_JOURNAL_LINE', 'Journal amounts must be non-negative.', 400),
        );
      }
      if (line.side === 'DEBIT') debits = debits.plus(amt);
      else credits = credits.plus(amt);
    }
    if (!roundMoney(debits).equals(roundMoney(credits))) {
      return err(
        new DomainError(
          'UNBALANCED_LEDGER',
          `Double-entry invariant violated: DEBIT ${formatMoney(debits)} != CREDIT ${formatMoney(credits)}.`,
          500,
        ),
      );
    }
    return ok(undefined);
  }

  private static buildSettlementJournalLines(params: {
    readonly orderId: string;
    readonly paymentMethod: PaymentChannelMode;
    readonly isCashChannel: boolean;
    readonly grossOrderTotal: Decimal;
    readonly cashOrGatewayCollected: Decimal;
    readonly loyaltyDiscount: Decimal;
    readonly commissionFee: Decimal;
    readonly commissionVat: Decimal;
    readonly totalPlatformFee: Decimal;
  }): JournalLineSpec[] {
    const lines: JournalLineSpec[] = [];
    if (params.cashOrGatewayCollected.gt(0)) {
      lines.push({
        accountCode: params.isCashChannel ? 'MERCHANT_CASH_CLEARING' : 'PLATFORM_GATEWAY_CLEARING',
        side: 'DEBIT',
        amount: formatMoney(params.cashOrGatewayCollected),
        description: `Order ${params.orderId} funds collected via ${params.paymentMethod}`,
      });
    }
    if (params.loyaltyDiscount.gt(0)) {
      lines.push({
        accountCode: 'LOYALTY_LIABILITY_REDEEMED',
        side: 'DEBIT',
        amount: formatMoney(params.loyaltyDiscount),
        description: `Loyalty points applied on order ${params.orderId}`,
      });
    }
    if (params.isCashChannel) {
      if (params.cashOrGatewayCollected.gt(0)) {
        lines.push({
          accountCode: 'MERCHANT_CASH_CLEARING',
          side: 'CREDIT',
          amount: formatMoney(params.cashOrGatewayCollected),
          description: 'Merchant cash collected directly on cash/COD order',
        });
      }
      if (params.totalPlatformFee.gt(0)) {
        lines.push({
          accountCode: 'MERCHANT_CASH_RECEIVABLE',
          side: 'DEBIT',
          amount: formatMoney(params.totalPlatformFee),
          description: 'Commission owed by merchant on cash/COD order',
        });
      }
    } else {
      const merchantNetPayable = roundMoney(params.grossOrderTotal.minus(params.totalPlatformFee));
      lines.push({
        accountCode: 'MERCHANT_PAYABLE',
        side: 'CREDIT',
        amount: formatMoney(merchantNetPayable),
        description: 'Net merchant payable from online/terminal order',
      });
    }
    if (params.commissionFee.gt(0)) {
      lines.push({
        accountCode: 'PLATFORM_COMMISSION_REVENUE',
        side: 'CREDIT',
        amount: formatMoney(params.commissionFee),
        description: 'Platform commission net revenue',
      });
    }
    if (params.commissionVat.gt(0)) {
      lines.push({
        accountCode: 'OUTPUT_VAT_PAYABLE',
        side: 'CREDIT',
        amount: formatMoney(params.commissionVat),
        description: 'Output VAT on platform commission',
      });
    }
    return lines;
  }

  public recordOrderSettlement(
    input: RecordOrderSettlementInput,
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.settledOrderIds.includes(input.orderId)) {
      return ok(undefined);
    }

    const grossOrderTotal = roundMoney(input.subtotal.plus(input.vat).plus(input.deliveryFee));
    const loyaltyDiscount = roundMoney(input.loyaltyDiscount);
    const cashOrGatewayCollected = roundMoney(grossOrderTotal.minus(loyaltyDiscount));
    const shieldCap = roundMoney(input.freeTurnoverShieldAmount ?? new Decimal(0));
    const shieldUsed = roundMoney(input.settledTurnoverUsed ?? new Decimal(0));
    const shieldRemaining = Decimal.max(new Decimal(0), shieldCap.minus(shieldUsed));
    const shieldConsumedDelta = Decimal.min(input.subtotal, shieldRemaining);
    const commissionableAmount = roundMoney(input.subtotal.minus(shieldConsumedDelta));
    const commissionFee = roundMoney(
      commissionableAmount.mul(input.commissionRatePercent).div(100),
    );
    const commissionVat = roundMoney(input.commissionVat);
    const totalPlatformFee = roundMoney(commissionFee.plus(commissionVat));
    const isCashChannel = input.paymentMethod === 'CASH' || input.paymentMethod === 'COD';

    const lines = FinancialLedgerAggregate.buildSettlementJournalLines({
      orderId: input.orderId,
      paymentMethod: input.paymentMethod,
      isCashChannel,
      grossOrderTotal,
      cashOrGatewayCollected,
      loyaltyDiscount,
      commissionFee,
      commissionVat,
      totalPlatformFee,
    });

    const balanced = FinancialLedgerAggregate.assertBalanced(lines);
    if (!balanced.ok) return balanced;

    this.raiseEvent<BillingSettlementRecordedPayload>(
      'BillingSettlementRecorded',
      {
        orderId: input.orderId,
        branchId: input.branchId,
        brandId: input.brandId,
        customerId: input.customerId,
        paymentMethod: input.paymentMethod,
        gatewayReference: input.gatewayReference,
        subtotal: formatMoney(input.subtotal),
        vat: formatMoney(input.vat),
        deliveryFee: formatMoney(input.deliveryFee),
        loyaltyDiscount: formatMoney(loyaltyDiscount),
        shieldConsumedDelta: formatMoney(shieldConsumedDelta),
        commissionableAmount: formatMoney(commissionableAmount),
        commissionFee: formatMoney(commissionFee),
        commissionVat: formatMoney(commissionVat),
        grossTotal: formatMoney(grossOrderTotal),
        allowLoyaltyEarn: input.allowLoyaltyEarn,
        journalLines: lines,
      },
      metadata,
    );
    return ok(undefined);
  }

  public recordRefund(input: RecordOrderRefundInput, metadata: EventMetadata): Result<void> {
    const refundAmt = roundMoney(input.refundAmount);
    const grossTotal = roundMoney(input.orderGrossTotal);
    const alreadyRefunded = roundMoney(this.state.refundedByOrderId[input.orderId] ?? '0.00');

    if (refundAmt.lte(0) || alreadyRefunded.plus(refundAmt).gt(grossTotal)) {
      return err(
        new DomainError('INVALID_REFUND', 'Cumulative refund amount exceeds order total.', 400),
      );
    }

    const formattedAmt = formatMoney(refundAmt);
    const lines: JournalLineSpec[] = [
      {
        accountCode: 'MERCHANT_PAYABLE',
        side: 'DEBIT',
        amount: formattedAmt,
        description: `Refund debit for order ${input.orderId}: ${input.reason}`,
      },
      {
        accountCode: 'PLATFORM_GATEWAY_CLEARING',
        side: 'CREDIT',
        amount: formattedAmt,
        description: `Gateway refund credit (${input.gatewayRefundReference})`,
      },
    ];

    const balanced = FinancialLedgerAggregate.assertBalanced(lines);
    if (!balanced.ok) return balanced;

    this.raiseEvent<BillingRefundRecordedPayload>(
      'BillingRefundRecorded',
      {
        orderId: input.orderId,
        branchId: input.branchId,
        brandId: input.brandId,
        refundAmount: formattedAmt,
        gatewayRefundReference: input.gatewayRefundReference,
        reason: input.reason,
        journalLines: lines,
      },
      metadata,
    );

    return ok(undefined);
  }

  public createSettlement(
    input: CreateMerchantSettlementInput,
    metadata: EventMetadata,
  ): Result<MerchantSettlementCreatedDto> {
    if (input.isPayoutHeld) {
      return err(
        new DomainError(
          'PAYOUT_HOLD_ACTIVE',
          'Merchant payout is temporarily held pending an active compliance/risk hold review.',
          403,
        ),
      );
    }
    const grossOnline = money(this.state.merchantPayable);
    const cashReceivable = money(this.state.cashCommissionReceivable);
    if (grossOnline.isZero() && cashReceivable.isZero()) {
      return err(new DomainError('NOTHING_TO_SETTLE', 'No unsettled billing entries found.', 409));
    }

    const now = input.settledAt ?? new Date();
    const netPayout = roundMoney(grossOnline.minus(cashReceivable));
    const formattedNetPayout = formatMoney(netPayout);
    const requestLoyaltyOffset = Boolean(input.applyLoyaltyOffset && cashReceivable.gt(0));
    const isPaidImmediately = Boolean(input.markPaidReference && !requestLoyaltyOffset);
    const settlementId = crypto.randomUUID();

    this.raiseEvent<MerchantSettlementCreatedPayload>(
      'MerchantSettlementCreated',
      {
        settlementId,
        brandId: this.id,
        periodStart: new Date(now.getTime() - 7 * 86_400_000).toISOString(),
        periodEnd: now.toISOString(),
        grossOnlinePayable: formatMoney(grossOnline),
        cashCommissionReceivable: formatMoney(cashReceivable),
        loyaltyFeeOffset: '0.00',
        commissionVat: '0.00',
        netPayout: formattedNetPayout,
        status: isPaidImmediately ? 'PAID' : 'PENDING_PAYOUT',
        payoutReference: isPaidImmediately ? input.markPaidReference : undefined,
        paidAt: isPaidImmediately ? now.toISOString() : undefined,
        requestLoyaltyOffset,
      },
      metadata,
    );
    return ok({
      settlementId,
      netPayout: formattedNetPayout,
    });
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'BillingSettlementRecorded') {
      const p = event.payload as BillingSettlementRecordedPayload;
      if (!this.state.settledOrderIds.includes(p.orderId)) {
        this.state.settledOrderIds.push(p.orderId);
      }
      const totalFee = money(p.commissionFee).plus(money(p.commissionVat));
      if (p.paymentMethod === 'CASH' || p.paymentMethod === 'COD') {
        this.state.cashCommissionReceivable = formatMoney(
          money(this.state.cashCommissionReceivable).plus(totalFee),
        );
      } else {
        const netPayable = money(p.grossTotal).minus(totalFee);
        this.state.merchantPayable = formatMoney(
          money(this.state.merchantPayable).plus(netPayable),
        );
      }
    } else if (event.eventType === 'BillingRefundRecorded') {
      const p = event.payload as BillingRefundRecordedPayload;
      this.state.merchantPayable = formatMoney(
        money(this.state.merchantPayable).minus(money(p.refundAmount)),
      );
      const prevRefunded = money(this.state.refundedByOrderId[p.orderId] ?? '0.00');
      this.state.refundedByOrderId[p.orderId] = formatMoney(
        prevRefunded.plus(money(p.refundAmount)),
      );
    } else if (event.eventType === 'MerchantSettlementCreated') {
      this.state.merchantPayable = '0.00';
      this.state.cashCommissionReceivable = '0.00';
    }
  }

  public get snapshot(): Readonly<FinancialLedgerState> {
    return this.state;
  }
}
