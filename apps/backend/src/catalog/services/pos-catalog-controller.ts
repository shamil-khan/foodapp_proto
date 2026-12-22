import type { KdsRoutingTarget } from '@foodapp/db';
import type { Context } from 'hono';
import type { ItemModifierEntry, MenuPricingMode } from '@/catalog/domain/catalog-events';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

// Thin HTTP controller for POS branch catalog, category CRUD, item CRUD, modifiers, and pricing governance
export class PosCatalogController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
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

  async getPricingPolicy(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
      branchId?: string;
    },
  ) {
    const brandId = query.brandId ?? this.request.brandId;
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
        branchId: query.branchId ?? this.request.branchId,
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

  async upsertBranchMenuOverride(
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
    const res = await this.commandBus.dispatch('UpsertBranchMenuOverride', {
      branchId: params.branchId,
      menuItemId: params.itemId,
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
      menuItemId: params.itemId,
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
    const brandId = query.brandId ?? this.request.brandId;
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
    const res = await this.commandBus.dispatch('CreateMenuCategory', body);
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
    const res = await this.commandBus.dispatch('UpdateMenuCategory', {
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
    const res = await this.commandBus.dispatch('DeleteMenuCategory', {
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

  async createMenuItem(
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
    const res = await this.commandBus.dispatch('CreateMenuItem', {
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
        menuItemId: res.value.id,
      },
      201,
    );
  }

  async updateMenuItem(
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
    const res = await this.commandBus.dispatch('UpdateMenuItem', {
      menuItemId: params.itemId,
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

  async deleteMenuItem(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeleteMenuItem', {
      menuItemId: params.itemId,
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
      menuItemId: params.itemId,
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

  async updateMenuItemPrice(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
    body: {
      newBasePrice: number;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateMenuItemPrice', {
      menuItemId: params.itemId,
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
