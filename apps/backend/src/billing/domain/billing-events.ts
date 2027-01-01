import type { DomainEvent } from '@/core/domain/domain-event';
import type {
  BillingCycle,
  BrandSubscriptionStatus,
  BrandType,
  LegalAgreementType,
  RiskHoldCategory,
  RiskHoldScope,
  RiskHoldSeverity,
  RiskHoldStatus,
} from '@/core/domain/shared-types';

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
  readonly shieldConsumedDelta: string;
  readonly commissionableAmount: string;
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

export interface BrandSubscriptionLockedPayload {
  readonly subscriptionId: string;
  readonly brandId: string;
  readonly planId: string;
  readonly planCode: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: BrandType;
  readonly billingCycle: BillingCycle;
  readonly lockedMonthlyBaseFee: string;
  readonly lockedCommissionRatePercent: string;
  readonly lockedFreeTurnoverShieldAmount: string;
  readonly lockedDiscountPercent: string;
  readonly promoEndsAt: string | null;
  readonly commitmentEndsAt: string;
  readonly subscriptionStatus: BrandSubscriptionStatus;
  readonly addonModuleKeys: readonly string[];
}

export interface CustomQuoteActivatedPayload {
  readonly subscriptionId: string;
  readonly brandId: string;
  readonly lockedMonthlyBaseFee: string;
  readonly lockedCommissionRatePercent: string;
  readonly lockedFreeTurnoverShieldAmount: string;
  readonly commitmentEndsAt: string;
  readonly auditReason: string;
}

export interface MandatoryNoticeIssuedPayload {
  readonly subscriptionId: string;
  readonly brandId: string;
  readonly noticeType: 'FEE_CHANGE' | 'DEACTIVATION';
  readonly noticeDaysApplied: number;
  readonly noticeEffectiveAt: string;
  readonly reason: string;
}

export interface BrandRiskHoldPlacedPayload {
  readonly holdId: string;
  readonly brandId: string;
  readonly caseReference: string;
  readonly caseCategory: RiskHoldCategory;
  readonly severity: RiskHoldSeverity;
  readonly holdScope: RiskHoldScope;
  readonly title: string;
  readonly merchantVisibleReason: string;
  readonly internalInvestigationNotes: string | null;
  readonly heldAmountAtStart: string;
  readonly currencyCode: string;
  readonly holdStartedAt: string;
  readonly holdExpiresAt: string;
  readonly placedByUserId: string;
}

export interface BrandRiskHoldStatusUpdatedPayload {
  readonly holdId: string;
  readonly brandId: string;
  readonly nextStatus: RiskHoldStatus;
  readonly resolutionOutcome: string;
  readonly resolvedAt: string;
  readonly resolvedByUserId: string;
}

export interface RegionalLegalAgreementPublishedPayload {
  readonly agreementId: string;
  readonly countryCode: string;
  readonly agreementType: LegalAgreementType;
  readonly version: string;
  readonly locale: string;
  readonly title: string;
  readonly summaryOfChanges: string | null;
  readonly contentMarkdown: string;
  readonly contentSha256: string;
  readonly governingLawJurisdiction: string;
  readonly disputeResolutionVenue: string;
  readonly feeChangeNoticeDays: number;
  readonly deactivationNoticeDays: number;
  readonly payoutHoldMaxDays: number;
  readonly requiresExplicitScrollToBottom: boolean;
  readonly effectiveFrom: string;
  readonly publishedByUserId: string;
}

export type BillingSettlementRecordedEvent = DomainEvent<BillingSettlementRecordedPayload>;

export type BillingRefundRecordedEvent = DomainEvent<BillingRefundRecordedPayload>;

export type MerchantSettlementCreatedEvent = DomainEvent<MerchantSettlementCreatedPayload>;

export type MerchantLoyaltyOffsetRequestedEvent =
  DomainEvent<MerchantLoyaltyOffsetRequestedPayload>;

export interface BrandPaymentCardAddedPayload {
  readonly cardId: string;
  readonly brandId: string;
  readonly gatewayCode: string;
  readonly gatewayCustomerId: string;
  readonly paymentMethodToken: string;
  readonly cardBrand: string;
  readonly last4: string;
  readonly expiryMonth: number;
  readonly expiryYear: number;
  readonly holderName: string;
  readonly billingPostcode: string | null;
  readonly billingCountryCode: string;
  readonly isPrimary: boolean;
}

export interface PrimaryBrandCardSetPayload {
  readonly cardId: string;
  readonly brandId: string;
}

export interface BrandPaymentCardDeletedPayload {
  readonly cardId: string;
  readonly brandId: string;
}

export interface RegionalBillingPlanUpsertedPayload {
  readonly planId: string;
  readonly isNew: boolean;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: BrandType;
  readonly planCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly pricingModel: string;
  readonly monthlyBaseFee: string;
  readonly commissionRatePercent: string;
  readonly freeTurnoverShieldAmount: string;
  readonly includedModuleKeysCsv: string;
  readonly sortOrder: number;
}

export interface RegionalDiscountPolicyUpsertedPayload {
  readonly discountPolicyId: string;
  readonly isNew: boolean;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly name: string;
  readonly halfYearlyDiscountPercent: string;
  readonly yearlyDiscountPercent: string;
  readonly launchPromoPercent: string;
  readonly launchPromoMonths: number;
  readonly referralBonusPercent: string;
}

export interface BrandOnboardedBillingPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly brandType: BrandType;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly payoutAccountId: string | null;
  readonly planId: string;
  readonly billingCycle: BillingCycle;
  readonly addonModuleKeys: readonly string[];
  readonly selectedGatewayCode: string;
  readonly paymentMethodToken: string | null;
  readonly agreementId: string;
  readonly termsAcceptedVersion: string;
  readonly acceptedIp: string;
  readonly acceptedUserAgent: string;
  readonly ownerStaffId: string;
  readonly ownerName: string;
}
