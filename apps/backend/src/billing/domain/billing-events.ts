import type { DomainEvent } from '@/core/domain/domain-event';

export type PaymentChannelMode =
  | 'CASH'
  | 'COD'
  | 'CARD_TERMINAL'
  | 'ONLINE_GATEWAY'
  | 'LOYALTY_POINTS';

export type AccountSide = 'DEBIT' | 'CREDIT';

export interface JournalLineSpec {
  readonly accountCode: string;
  readonly side: AccountSide;
  readonly amount: string;
  readonly description: string;
}

export interface BillingSettlementRecordedPayload {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly customerId?: string;
  readonly paymentMethod: PaymentChannelMode;
  readonly gatewayReference?: string;
  readonly subtotal: string;
  readonly vat: string;
  readonly deliveryFee: string;
  readonly loyaltyDiscount: string;
  readonly commissionFee: string;
  readonly commissionVat: string;
  readonly grossTotal: string;
  readonly allowLoyaltyEarn: boolean;
  readonly journalLines: readonly JournalLineSpec[];
}

export interface BillingRefundRecordedPayload {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly refundAmount: string;
  readonly gatewayRefundReference?: string;
  readonly reason: string;
  readonly journalLines: readonly JournalLineSpec[];
}

export interface MerchantSettlementCreatedPayload {
  readonly settlementId: string;
  readonly brandId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly grossOnlinePayable: string;
  readonly cashCommissionReceivable: string;
  readonly loyaltyFeeOffset: string;
  readonly commissionVat: string;
  readonly netPayout: string;
  readonly status: 'PENDING_PAYOUT' | 'PAID' | 'HELD_FROZEN';
  readonly payoutReference?: string;
  readonly paidAt?: string;
  readonly requestLoyaltyOffset: boolean;
}

export interface MerchantLoyaltyOffsetRequestedPayload {
  readonly settlementId: string;
  readonly brandId: string;
  readonly maxOffset: string;
  readonly markPaidReference?: string;
}

export type BillingSettlementRecordedEvent = DomainEvent<BillingSettlementRecordedPayload>;

export type BillingRefundRecordedEvent = DomainEvent<BillingRefundRecordedPayload>;

export type MerchantSettlementCreatedEvent = DomainEvent<MerchantSettlementCreatedPayload>;

export type MerchantLoyaltyOffsetRequestedEvent =
  DomainEvent<MerchantLoyaltyOffsetRequestedPayload>;
