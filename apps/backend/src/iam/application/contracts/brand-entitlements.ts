import type { BrandOwnerPermission } from '@/core/domain/shared-types';

// Read-only entitlement contract decoupling IAM policy from the upcoming Subscription/Billing ADR.
// TODO(subscription-adr): Replace DefaultAllowAllEntitlementAdapter with a subscription-backed
// adapter once plan/entitlement tables and branch limits are finalized in the Subscription ADR.
export interface BrandEntitlementSnapshot {
  readonly brandId: string;
  readonly eligiblePermissions: readonly BrandOwnerPermission[];
  readonly maxBranches: number | null;
  readonly planCode: string | null;
}

export interface BrandEntitlements {
  getBrandEntitlements(brandId: string): Promise<BrandEntitlementSnapshot>;
}
