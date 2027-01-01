import type { KdsRoutingTarget } from '@foodapp/db';
import type { Context } from 'hono';
import type { BrandDiscountPresetsResponseDto } from '@/catalog/application/pricing/list-brand-discount-presets-query-handler';
import type {
  DiscountPresetType,
  ItemModifierEntry,
  MenuPricingMode,
} from '@/catalog/domain/catalog-events';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

// Thin HTTP controller for POS branch catalog, category CRUD, item CRUD, modifiers, and pricing governance
export class PosCatalogController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;

  constructor(commandBus: CommandBus, queryBus: QueryBus) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
  }

  async getPosBranchCatalog(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
  ) {
    try {
      const catalog = await this.queryBus.ask('GetPosBranchCatalog', {
        branchId: params.branchId,
      });
      return c.json(catalog, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async listBrandDiscountPresets(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    try {
      const data: BrandDiscountPresetsResponseDto = await this.queryBus.ask(
        'ListBrandDiscountPresets',
        {
          brandId: query.brandId,
        },
      );
      return c.json(
        {
          enableCustomerDiscounts: data.enableCustomerDiscounts,
          presets: Array.from(data.presets),
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async createBrandDiscountPreset(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      label: string;
      discountType: DiscountPresetType;
      discountValue: string;
      sortOrder?: number;
    },
  ) {
    const res = await this.commandBus.dispatch('CreateBrandDiscountPreset', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async updateBrandDiscountPreset(
    c: Context<AppEnv>,
    params: {
      presetId: string;
    },
    body: {
      label?: string;
      discountType?: DiscountPresetType;
      discountValue?: string;
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateBrandDiscountPreset', {
      presetId: params.presetId,
      label: body.label,
      discountType: body.discountType,
      discountValue: body.discountValue,
      isActive: body.isActive,
      sortOrder: body.sortOrder,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deleteBrandDiscountPreset(
    c: Context<AppEnv>,
    params: {
      presetId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeleteBrandDiscountPreset', {
      presetId: params.presetId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async getPricingPolicy(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
      branchId?: string;
    },
  ) {
    const brandId = query.brandId ?? getAmbientRequest().brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        400,
      );
    }

    try {
      const policy = await this.queryBus.ask('GetPricingPolicy', {
        brandId,
        branchId: query.branchId ?? getAmbientRequest().branchId,
      });
      return c.json(policy, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async upsertPricingPolicy(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      branchId?: string | null;
      menuPricingMode: MenuPricingMode;
      maxDirectPriceDeltaPercent: number;
      allowBranchLocalItems: boolean;
      maxDirectOrderDiscountPercent: number;
      allowFullCompWaiveOff: boolean;
      requireReasonForCompOrDiscount: boolean;
      maxDirectRefundAmount: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpsertPricingPolicy', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async upsertBranchCatalogOverride(
    c: Context<AppEnv>,
    params: {
      branchId: string;
      itemId: string;
    },
    body: {
      isIncluded?: boolean;
      isAvailable?: boolean;
      proposedPrice?: number | null;
    },
  ) {
    const res = await this.commandBus.dispatch('UpsertBranchCatalogOverride', {
      branchId: params.branchId,
      catalogItemId: params.itemId,
      isIncluded: body.isIncluded,
      isAvailable: body.isAvailable,
      priceOverride: body.proposedPrice,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async reviewPriceOverride(
    c: Context<AppEnv>,
    params: {
      branchId: string;
      itemId: string;
    },
    body: {
      decision: 'APPROVED' | 'REJECTED';
      reviewNote?: string;
    },
  ) {
    const res = await this.commandBus.dispatch('ReviewPriceOverride', {
      branchId: params.branchId,
      catalogItemId: params.itemId,
      decision: body.decision,
      reviewNote: body.reviewNote,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async listBrandCategories(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    const brandId = query.brandId ?? getAmbientRequest().brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }

    const categories = await this.queryBus.ask('ListBrandCategories', {
      brandId,
    });
    return c.json(
      {
        categories: categories.map((cat) => ({
          id: cat.id,
          brandId: cat.brandId,
          name: cat.name,
          sortWeight: cat.sortWeight,
        })),
      },
      200,
    );
  }

  async createCategory(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      name: string;
      sortWeight?: number;
    },
  ) {
    const res = await this.commandBus.dispatch('CreateCategory', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        categoryId: res.value.id,
        name: body.name.trim(),
      },
      201,
    );
  }

  async updateCategory(
    c: Context<AppEnv>,
    params: {
      categoryId: string;
    },
    body: {
      name?: string;
      sortWeight?: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateCategory', {
      categoryId: params.categoryId,
      name: body.name,
      sortWeight: body.sortWeight,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deleteCategory(
    c: Context<AppEnv>,
    params: {
      categoryId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeleteCategory', {
      categoryId: params.categoryId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async createCatalogItem(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      branchId?: string | null;
      categoryId: string;
      name: string;
      description?: string;
      basePrice: number;
      vatRate?: number;
      imageUrl?: string | null;
      allergenFlags?: string[];
      ingredientTags?: string[];
      kdsTarget?: KdsRoutingTarget;
    },
  ) {
    const res = await this.commandBus.dispatch('CreateCatalogItem', {
      brandId: body.brandId,
      branchId: body.branchId,
      categoryId: body.categoryId,
      name: body.name,
      description: body.description,
      basePrice: body.basePrice,
      vatRate: body.vatRate,
      imageUrl: body.imageUrl ?? undefined,
      allergenFlags: body.allergenFlags,
      ingredientTags: body.ingredientTags,
      kdsTarget: body.kdsTarget,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        catalogItemId: res.value.id,
      },
      201,
    );
  }

  async updateCatalogItem(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
    body: {
      categoryId?: string;
      name?: string;
      description?: string | null;
      basePrice?: number;
      vatRate?: number;
      imageUrl?: string | null;
      allergenFlags?: string[];
      ingredientTags?: string[];
      kdsTarget?: KdsRoutingTarget;
      isActive?: boolean;
      expectedRowVersion?: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateCatalogItem', {
      catalogItemId: params.itemId,
      categoryId: body.categoryId,
      name: body.name,
      description: body.description,
      basePrice: body.basePrice,
      vatRate: body.vatRate,
      imageUrl: body.imageUrl,
      allergenFlags: body.allergenFlags,
      ingredientTags: body.ingredientTags,
      kdsTarget: body.kdsTarget,
      isActive: body.isActive,
      expectedRowVersion: body.expectedRowVersion,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deleteCatalogItem(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeleteCatalogItem', {
      catalogItemId: params.itemId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async upsertItemModifiers(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
    body: {
      modifiers: ItemModifierEntry[];
    },
  ) {
    const res = await this.commandBus.dispatch('UpsertItemModifiers', {
      catalogItemId: params.itemId,
      modifiers: body.modifiers,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        modifiers: Array.from(res.value.modifiers),
      },
      200,
    );
  }

  async updateCatalogItemPrice(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
    body: {
      newBasePrice: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateCatalogItemPrice', {
      catalogItemId: params.itemId,
      newBasePrice: body.newBasePrice,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
