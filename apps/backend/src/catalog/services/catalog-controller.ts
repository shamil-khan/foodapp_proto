import type { KdsRoutingTarget, MenuPricingPolicyMode, PriceApprovalStatus } from '@foodapp/db';
import type { Context } from 'hono';
import type { BrandCategoryDto, DiscoverDishesResultDto } from '@/catalog/application/queries';
import type { CompiledMenuSnapshot } from '@/catalog/domain/menu-snapshot-builder';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { DomainError, Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

export class CatalogController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async discoverDishes(
    c: Context<AppEnv>,
    query: {
      countryCode?: string;
      city?: string;
      county?: string;
      postcode?: string;
      q?: string;
      tag?: string;
      branchId?: string;
      skip?: number;
      take?: number;
    },
  ) {
    const result = await this.queryBus.ask<DiscoverDishesResultDto>('DiscoverDishes', query);
    return c.json(
      {
        items: [
          ...result.items,
        ].map((item) => ({
          ...item,
          ingredientTags: [
            ...item.ingredientTags,
          ],
          allergenFlags: [
            ...item.allergenFlags,
          ],
        })),
        total: result.total,
        skip: result.skip,
        take: result.take,
        hasMore: result.hasMore,
      },
      200,
    );
  }

  async getBranchMenuSnapshot(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    query: {
      tag?: string;
    },
  ) {
    const snapshot = await this.queryBus.ask<CompiledMenuSnapshot | null>('GetBranchMenuSnapshot', {
      branchId: params.branchId,
      tag: query.tag,
    });
    if (!snapshot)
      return c.json(
        {
          code: 'NOT_FOUND',
          error: 'Branch menu not found',
        },
        404,
      );
    return c.json(snapshot, 200);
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
    const categories = await this.queryBus.ask<BrandCategoryDto[]>('ListBrandCategories', {
      brandId,
    });
    return c.json(
      {
        categories,
      },
      200,
    );
  }

  async upsertPricingPolicy(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      branchId?: string | null;
      menuPricingMode: MenuPricingPolicyMode;
      maxDirectPriceDeltaPercent: number;
      allowBranchLocalItems: boolean;
      maxDirectOrderDiscountPercent: number;
      allowFullCompWaiveOff: boolean;
      requireReasonForCompOrDiscount: boolean;
      maxDirectRefundAmount: number;
    },
  ) {
    const brandId = body.brandId ?? this.request.brandId;
    if (!brandId)
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'UpsertPricingPolicy',
      {
        ...body,
        brandId,
      },
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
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
    const result = await this.commandBus.dispatch<
      Result<
        {
          approvalStatus: PriceApprovalStatus;
          priceOverride: number | null;
          pendingPriceOverride: number | null;
        },
        DomainError
      >
    >('UpsertBranchMenuOverride', {
      branchId: params.branchId,
      menuItemId: params.itemId,
      ...body,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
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
    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'ReviewPriceOverride',
      {
        branchId: params.branchId,
        menuItemId: params.itemId,
        ...body,
      },
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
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
      categoryId: string;
      branchId?: string | null;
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
    const brandId = body.brandId ?? this.request.brandId;
    if (!brandId)
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    const result = await this.commandBus.dispatch<
      Result<
        {
          menuItemId: string;
        },
        DomainError
      >
    >('CreateMenuItem', {
      ...body,
      brandId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }
}
