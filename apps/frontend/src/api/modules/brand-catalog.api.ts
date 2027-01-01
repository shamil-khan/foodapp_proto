import { queryOptions } from '@tanstack/react-query';
import type { BrandDiscountPresetItem } from '@/api/types';
import { api } from '@/lib/api-client';
import { API_ROUTES, catalogKeys } from '@/lib/api-routes';

// Centralized Brand Lifecycle & Catalog Floor Discount Presets API facade
export const brandCatalogQueries = {
  discountPresets: () =>
    queryOptions({
      queryKey: catalogKeys.discountPresets(),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.CATALOG.DISCOUNT_PRESETS);
        return (
          (
            data as
              | {
                  readonly presets?: readonly BrandDiscountPresetItem[];
                }
              | undefined
          )?.presets ?? []
        );
      },
    }),
};

export async function updateBrandCommercialSettings(body: {
  readonly enableCustomerDiscounts: boolean;
}) {
  await api.PATCH(API_ROUTES.BRAND.SETTINGS, {
    body,
  });
}

export async function relocateBrandBranch(
  branchId: string,
  body: {
    readonly city: string;
    readonly postcodeSector: string;
    readonly streetAddress: string;
    readonly relocationReason: string;
  },
) {
  await api.PATCH(API_ROUTES.BRAND.BRANCH_RELOCATE, {
    params: {
      path: {
        branchId,
      },
    },
    body,
  });
}

export async function deactivateBrandBranch(
  branchId: string,
  body: {
    readonly deactivationReason: string;
  },
) {
  await api.POST(API_ROUTES.BRAND.BRANCH_DEACTIVATE, {
    params: {
      path: {
        branchId,
      },
    },
    body,
  });
}

export async function createBrandDiscountPreset(body: {
  readonly label: string;
  readonly discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  readonly discountValue: string;
  readonly requiresReason?: boolean;
  readonly sortOrder?: number;
}) {
  await api.POST(API_ROUTES.CATALOG.DISCOUNT_PRESETS, {
    body,
  });
}

export async function updateBrandDiscountPreset(
  presetId: string,
  body: {
    readonly label?: string;
    readonly discountValue?: string;
    readonly requiresReason?: boolean;
    readonly isActive?: boolean;
  },
) {
  await api.PATCH(API_ROUTES.CATALOG.DISCOUNT_PRESET_BY_ID, {
    params: {
      path: {
        presetId,
      },
    },
    body,
  });
}

export async function deleteBrandDiscountPreset(presetId: string) {
  await api.DELETE(API_ROUTES.CATALOG.DISCOUNT_PRESET_BY_ID, {
    params: {
      path: {
        presetId,
      },
    },
  });
}
