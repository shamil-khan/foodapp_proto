import type { KdsRoutingTarget } from '@foodapp/db';
import type { Context } from 'hono';
import type { PosBranchCatalogDto } from '@/catalog/application';
import type { PricingPolicyConfig } from '@/catalog/domain/pricing-workflow';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError, type Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

export class PosCatalogController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  public async getPosBranchCatalog(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
  ) {
    try {
      const data = await this.queryBus.ask<PosBranchCatalogDto>('GetPosBranchCatalog', {
        branchId: params.branchId,
      });
      return c.json(
        {
          ...data,
          categories: data.categories.map((cat) => ({
            ...cat,
          })),
          items: data.items.map((item) => ({
            ...item,
            allergenFlags: [
              ...item.allergenFlags,
            ],
            ingredientTags: [
              ...item.ingredientTags,
            ],
            modifiers: item.modifiers.map((mod) => ({
              ...mod,
            })),
          })),
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  public async getPricingPolicy(
    c: Context<AppEnv>,
    queryParams: {
      brandId?: string;
      branchId?: string;
    },
  ) {
    const brandId = queryParams.brandId ?? this.request.brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }
    try {
      const data = await this.queryBus.ask<PricingPolicyConfig>('GetPricingPolicy', {
        brandId,
        branchId: queryParams.branchId ?? null,
      });
      return c.json(data, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  public async createCategory(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      name: string;
      sortWeight?: number;
    },
  ) {
    const brandId = body.brandId ?? this.request.brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }
    const res = await this.commandBus.dispatch<
      Result<
        {
          categoryId: string;
          name: string;
        },
        DomainError
      >
    >('CreateMenuCategory', {
      brandId,
      name: body.name,
      sortWeight: body.sortWeight,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  public async updateCategory(
    c: Context<AppEnv>,
    params: {
      categoryId: string;
    },
    body: {
      name?: string;
      sortWeight?: number;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('UpdateMenuCategory', {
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

  public async deleteCategory(
    c: Context<AppEnv>,
    params: {
      categoryId: string;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteMenuCategory', {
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

  public async updateMenuItem(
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
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('UpdateMenuItem', {
      itemId: params.itemId,
      ...body,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  public async deleteMenuItem(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteMenuItem', {
      itemId: params.itemId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  public async upsertItemModifiers(
    c: Context<AppEnv>,
    params: {
      itemId: string;
    },
    body: {
      modifiers: Array<{
        id?: string;
        name: string;
        extraPrice: number;
      }>;
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          modifiers: Array<{
            id: string;
            name: string;
            extraPrice: number;
          }>;
        },
        DomainError
      >
    >('UpsertItemModifiers', {
      itemId: params.itemId,
      modifiers: body.modifiers,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }
}
