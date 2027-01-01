import {
  BrandSubscriptionAddonTable,
  BrandSubscriptionTable,
  BrandTable,
  sqlSelect,
} from '@foodapp/db';
import {
  BRAND_TYPE_MODULES,
  type BrandType,
  FEATURE_MODULE_KEYS,
  type FeatureModuleKey,
  resolveEligiblePermissionsForBrand,
} from '@/core/domain/shared-types';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type {
  BrandEntitlementSnapshot,
  BrandEntitlements,
} from '@/iam/application/contracts/brand-entitlements';

const VALID_MODULE_KEYS = new Set<string>(FEATURE_MODULE_KEYS);

// Subscription-backed entitlement adapter resolving active FeatureModuleKeys and eligible BrandOwnerPermissions
export class BillingBrandEntitlementAdapter implements BrandEntitlements {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async getBrandEntitlements(brandId: string): Promise<BrandEntitlementSnapshot> {
    const bCols = BrandTable.cols;
    const brand = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          bCols.id,
          bCols.brandType,
          bCols.enableCustomerDiscounts,
        ])
        .whereEq(bCols.id, brandId)
        .activeOnly()
        .compile(),
    );

    const brandType = (brand?.brandType ?? 'SINGLE_BRANCH') as BrandType;
    const enableCustomerDiscounts = Boolean(brand?.enableCustomerDiscounts);

    const sCols = BrandSubscriptionTable.cols;
    const sub = await this.readRepo.findOne(
      sqlSelect(BrandSubscriptionTable)
        .select([
          sCols.id,
          sCols.planCode,
        ])
        .whereEq(sCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );

    const moduleSet = new Set<FeatureModuleKey>(BRAND_TYPE_MODULES[brandType]);

    if (sub) {
      const aCols = BrandSubscriptionAddonTable.cols;
      const addons = await this.readRepo.findMany(
        sqlSelect(BrandSubscriptionAddonTable)
          .select([
            aCols.moduleKey,
          ])
          .whereEq(aCols.subscriptionId, sub.id)
          .activeOnly()
          .compile(),
      );
      for (const row of addons) {
        if (VALID_MODULE_KEYS.has(row.moduleKey)) {
          moduleSet.add(row.moduleKey as FeatureModuleKey);
        }
      }
    }

    const activeModules = Array.from(moduleSet);
    const eligiblePermissions = resolveEligiblePermissionsForBrand(
      brandType,
      activeModules,
      enableCustomerDiscounts,
    );

    return {
      brandId,
      brandType,
      activeModules,
      eligiblePermissions,
      maxBranches: brandType === 'MULTI_BRANCH' ? null : 1,
      planCode: sub?.planCode ?? null,
    };
  }
}
