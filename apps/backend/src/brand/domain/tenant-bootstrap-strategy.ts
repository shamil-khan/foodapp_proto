import {
  BRAND_OWNER_ROLE_NAME,
  type KitchenType,
  STANDARD_OPERATIONAL_ROLE_NAMES,
  type SystemRoleName,
} from '@foodapp/db';

export interface FulfillmentDefaults {
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
}

export interface TenantBootstrapPlan {
  readonly onboardingProfile: 'SIMPLE_SINGLE_SITE' | 'MULTI_BRANCH_ENTERPRISE';
  readonly rolesToSeed: readonly SystemRoleName[];
  readonly ownerRoleName: SystemRoleName;
  readonly fulfillmentDefaults: FulfillmentDefaults;
}

/**
 * GoF Strategy Pattern: Tailors onboarding roles & fulfillment defaults by seller archetype.
 */
export function resolveTenantBootstrapPlan(params: {
  kitchenType: KitchenType;
  isMultiBranchEnterprise?: boolean;
}): TenantBootstrapPlan {
  const fulfillmentDefaults: FulfillmentDefaults =
    params.kitchenType === 'HOME_KITCHEN'
      ? {
          supportsDineIn: false,
          supportsTakeaway: false,
          supportsPlatformDelivery: true,
        }
      : params.kitchenType === 'CLOUD_KITCHEN'
        ? {
            supportsDineIn: false,
            supportsTakeaway: true,
            supportsPlatformDelivery: true,
          }
        : {
            supportsDineIn: true,
            supportsTakeaway: true,
            supportsPlatformDelivery: true,
          };

  // Both single-site and multi-branch brands seed the full operational role hierarchy
  // alongside their protected owner principal so owners never start with bare STAFF only.
  // TODO(subscription-adr): Restrict multi-branch capabilities via BrandEntitlementPort, not by
  // omitting operational roles during onboarding.
  if (params.isMultiBranchEnterprise) {
    return {
      onboardingProfile: 'MULTI_BRANCH_ENTERPRISE',
      rolesToSeed: (
        [
          'BRAND_OWNER',
        ] as readonly SystemRoleName[]
      ).concat(STANDARD_OPERATIONAL_ROLE_NAMES),
      ownerRoleName: 'BRAND_OWNER',
      fulfillmentDefaults,
    };
  }

  return {
    onboardingProfile: 'SIMPLE_SINGLE_SITE',
    rolesToSeed: (
      [
        BRAND_OWNER_ROLE_NAME,
      ] as readonly SystemRoleName[]
    ).concat(STANDARD_OPERATIONAL_ROLE_NAMES),
    ownerRoleName: BRAND_OWNER_ROLE_NAME,
    fulfillmentDefaults,
  };
}
