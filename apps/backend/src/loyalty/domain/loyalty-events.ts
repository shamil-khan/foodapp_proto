import type { DomainEvent } from '@/core/domain/domain-event';

export type LoyaltyHolderType = 'CUSTOMER' | 'MERCHANT';

export type LoyaltyIssuerScope = 'PLATFORM' | 'MERCHANT';

export type LoyaltyEntryStatus =
  | 'HELD'
  | 'RELEASED'
  | 'REDEEMED'
  | 'PENDING_MATURATION'
  | 'AVAILABLE'
  | 'AUDIT_HOLD'
  | 'FROZEN'
  | 'EXPIRED'
  | 'REVOKED';

export type LoyaltyProgramStatus = 'ACTIVE' | 'PAUSED_REDEEM' | 'FROZEN';

export interface PointsHeldPayload {
  readonly userId: string;
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
  readonly orderId: string;
  readonly pointsHeld: number;
}

export interface PointsReleasedPayload {
  readonly userId: string;
  readonly holderId: string;
  readonly orderId: string;
  readonly pointsReleased: number;
  readonly reason: string;
}

export interface PointsRedeemedPayload {
  readonly userId: string;
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
  readonly orderId: string | null;
  readonly pointsRedeemed: number;
  readonly sourceType?: string;
  readonly auditReason?: string | null;
}

export interface PointsAccruedPendingPayload {
  readonly userId: string;
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
  readonly orderId: string | null;
  readonly sourceType: string;
  readonly pointsEarned: number;
  readonly maturesAt: string;
  readonly expiresAt: string;
}

export interface PointsRevokedPayload {
  readonly userId: string;
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly orderId: string | null;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
  readonly referenceEntryId: string;
  readonly pointsRevoked: number;
  readonly auditReason: string;
}

export interface LoyaltyHoldConfirmedPayload {
  readonly orderId: string;
  readonly userId: string;
  readonly pointsHeld: number;
  readonly discount: string;
  readonly issuerScope: LoyaltyIssuerScope;
}

export interface LoyaltyHoldFailedPayload {
  readonly orderId: string;
  readonly userId: string;
  readonly code: string;
  readonly reason: string;
}

export interface MerchantLoyaltyOffsetAppliedPayload {
  readonly settlementId: string;
  readonly brandId: string;
  readonly pointsRedeemed: number;
  readonly offset: string;
  readonly markPaidReference?: string;
}

export interface LoyaltyGovernanceUpdatedPayload {
  readonly policyId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly brandId: string | null;
  readonly status: LoyaltyProgramStatus;
  readonly freezeExpiry: boolean;
  readonly statusReason: string;
}

export interface PointsAuditStatusChangedPayload {
  readonly holderId: string;
  readonly entryId: string;
  readonly nextStatus: 'AUDIT_HOLD' | 'AVAILABLE';
  readonly auditReason: string;
}

export type PointsHeldEvent = DomainEvent<PointsHeldPayload>;

export type PointsReleasedEvent = DomainEvent<PointsReleasedPayload>;

export type PointsRedeemedEvent = DomainEvent<PointsRedeemedPayload>;

export type PointsAccruedPendingEvent = DomainEvent<PointsAccruedPendingPayload>;

export type PointsRevokedEvent = DomainEvent<PointsRevokedPayload>;

export type LoyaltyHoldConfirmedEvent = DomainEvent<LoyaltyHoldConfirmedPayload>;

export type LoyaltyHoldFailedEvent = DomainEvent<LoyaltyHoldFailedPayload>;

export type MerchantLoyaltyOffsetAppliedEvent = DomainEvent<MerchantLoyaltyOffsetAppliedPayload>;

export type LoyaltyGovernanceUpdatedEvent = DomainEvent<LoyaltyGovernanceUpdatedPayload>;

export type PointsAuditStatusChangedEvent = DomainEvent<PointsAuditStatusChangedPayload>;
