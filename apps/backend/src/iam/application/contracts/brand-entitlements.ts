import type { BrandOwnerPermission, BrandType, FeatureModuleKey } from '@/core/domain/shared-types';

export interface BrandEntitlementSnapshot {
  readonly brandId: string;
  readonly brandType: BrandType;
  readonly activeModules: readonly FeatureModuleKey[];
  readonly eligiblePermissions: readonly BrandOwnerPermission[];
  readonly maxBranches: number | null;
  readonly planCode: string | null;
}

export interface BrandEntitlements {
  getBrandEntitlements(brandId: string): Promise<BrandEntitlementSnapshot>;
}
