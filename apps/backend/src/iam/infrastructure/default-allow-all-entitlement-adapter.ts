import { BRAND_OWNER_PERMISSIONS } from '@foodapp/db';
import type {
  BrandEntitlementSnapshot,
  BrandEntitlements,
} from '@/iam/application/contracts/brand-entitlements';

// Temporary pass-through adapter keeping all 19 tenant permissions eligible until the
// Subscription/Billing ADR introduces real plan entitlements and branch caps.
// TODO(subscription-adr): Swap this DI binding in iam-staff-roles-slice.ts with the real
// subscription entitlement adapter; do not add subscription schema inside the POS Team ADR.
export class DefaultAllowAllEntitlementAdapter implements BrandEntitlements {
  async getBrandEntitlements(brandId: string): Promise<BrandEntitlementSnapshot> {
    return {
      brandId,
      eligiblePermissions: Array.from(BRAND_OWNER_PERMISSIONS),
      maxBranches: null,
      planCode: null,
    };
  }
}
