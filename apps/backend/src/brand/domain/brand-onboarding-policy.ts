import {
  BRAND_OWNER_ROLE_NAME,
  type BrandType,
  STANDARD_OPERATIONAL_ROLE_NAMES,
  type SystemRoleName,
} from '@/core/domain/shared-types';

export interface FulfillmentDefaults {
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
}

export interface BrandOnboardingPlan {
  readonly brandType: BrandType;
  readonly rolesToSeed: readonly SystemRoleName[];
  readonly ownerRoleName: SystemRoleName;
  readonly fulfillmentDefaults: FulfillmentDefaults;
}

// Tailors onboarding roles & fulfillment defaults by BrandType
export function resolveBrandOnboardingPolicy(params: {
  readonly brandType: BrandType;
}): BrandOnboardingPlan {
  const fulfillmentDefaults: FulfillmentDefaults =
    params.brandType === 'HOME_KITCHEN'
      ? {
          supportsDineIn: false,
          supportsTakeaway: false,
          supportsPlatformDelivery: true,
        }
      : params.brandType === 'CLOUD_KITCHEN'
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

  return {
    brandType: params.brandType,
    rolesToSeed: (
      [
        BRAND_OWNER_ROLE_NAME,
      ] as readonly SystemRoleName[]
    ).concat(STANDARD_OPERATIONAL_ROLE_NAMES),
    ownerRoleName: BRAND_OWNER_ROLE_NAME,
    fulfillmentDefaults,
  };
}
