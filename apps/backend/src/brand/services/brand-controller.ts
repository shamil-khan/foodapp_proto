import type { Context } from 'hono';
import type {
  AdminBrandSummaryDto,
  BrandBranchSummaryDto,
  BrandStorefrontResponseDto,
  StorefrontBranchDto,
  StorefrontBrandDto,
} from '@/brand/application/queries';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { DomainError, Result } from '@/core/domain/result';

function mapBrandError(c: Context<AppEnv>, error: DomainError) {
  const payload = {
    code: error.code,
    error: error.message,
  };
  if (error.statusCode === 401) return c.json(payload, 401);
  if (error.statusCode === 403) return c.json(payload, 403);
  if (error.statusCode === 404) return c.json(payload, 404);
  if (error.statusCode === 409) return c.json(payload, 409);
  return c.json(payload, 400);
}

export class BrandController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async listBrands(
    c: Context<AppEnv>,
    query: {
      search?: string;
      city?: string;
      county?: string;
      postcode?: string;
      onlineOnly?: 'true' | 'false';
      skip?: number;
      take?: number;
    },
  ) {
    const brands = await this.queryBus.ask<StorefrontBrandDto[]>('ListBrands', {
      search: query.search,
      city: query.city,
      county: query.county,
      postcode: query.postcode,
      onlineOnly: query.onlineOnly === 'true',
      skip: query.skip,
      take: query.take,
    });
    return c.json(
      {
        brands,
      },
      200,
    );
  }

  async registerBrand(c: Context<AppEnv>, body: Record<string, unknown>) {
    const result = await this.commandBus.dispatch<Result<Record<string, unknown>, DomainError>>(
      'RegisterBrand',
      body,
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(result.value, 201);
  }

  async resolveBrandByHandle(
    c: Context<AppEnv>,
    params: {
      brand: string;
    },
  ) {
    const resolved = await this.queryBus.ask<BrandStorefrontResponseDto | null>(
      'ResolveBrandByHandle',
      {
        brandHandle: params.brand,
      },
    );
    if (!resolved)
      return c.json(
        {
          code: 'NOT_FOUND',
          error: 'Brand not found or suspended',
        },
        404,
      );
    return c.json(resolved, 200);
  }

  async resolveBranchBySlug(
    c: Context<AppEnv>,
    params: {
      brand: string;
      city: string;
      branch: string;
    },
  ) {
    const resolved = await this.queryBus.ask<{
      brand: StorefrontBrandDto;
      branch: StorefrontBranchDto;
    } | null>('ResolveBranchBySlug', {
      brandHandle: params.brand,
      city: params.city,
      branch: params.branch,
    });
    if (!resolved)
      return c.json(
        {
          code: 'NOT_FOUND',
          error: 'Branch not found',
        },
        404,
      );
    return c.json(resolved, 200);
  }

  async listBrandBranches(
    c: Context<AppEnv>,
    query: {
      restaurantId?: string;
    },
  ) {
    const restaurantId = query.restaurantId ?? this.request.restaurantId;
    if (!restaurantId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'restaurantId is required',
        },
        403,
      );
    }
    const branches = await this.queryBus.ask<BrandBranchSummaryDto[]>('ListBrandBranches', {
      restaurantId,
    });
    return c.json(
      {
        branches,
      },
      200,
    );
  }

  async createBrandBranch(c: Context<AppEnv>, body: Record<string, unknown>) {
    const restaurantId = (body.restaurantId as string | undefined) ?? this.request.restaurantId;
    if (!restaurantId)
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'restaurantId is required',
        },
        403,
      );
    const result = await this.commandBus.dispatch<Result<Record<string, unknown>, DomainError>>(
      'CreateBrandBranch',
      {
        ...body,
        restaurantId,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(result.value, 201);
  }

  async updateBranchStatus(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    body: Record<string, unknown>,
  ) {
    const result = await this.commandBus.dispatch<Result<Record<string, unknown>, DomainError>>(
      'UpdateBranchOperationalStatus',
      {
        branchId: params.branchId,
        ...body,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(result.value, 200);
  }

  async updateBranchSettings(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    body: Record<string, unknown>,
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'UpdateBranchSettings',
      {
        branchId: params.branchId,
        ...body,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async reviewWhitelist(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    body: Record<string, unknown>,
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'ReviewTakeawayWhitelist',
      {
        branchId: params.branchId,
        ...body,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async listBrandsByAdmin(
    c: Context<AppEnv>,
    query: {
      search?: string;
    },
  ) {
    const brands = await this.queryBus.ask<AdminBrandSummaryDto[]>('ListAdminBrands', query);
    return c.json(
      {
        brands,
      },
      200,
    );
  }

  async createBrandByAdmin(c: Context<AppEnv>, body: Record<string, unknown>) {
    const result = await this.commandBus.dispatch<Result<Record<string, unknown>, DomainError>>(
      'CreateRestaurantByAdmin',
      {
        name: body.brandName,
        ...body,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(result.value, 201);
  }

  async updateBrandStatusByAdmin(
    c: Context<AppEnv>,
    params: {
      restaurantId: string;
    },
    body: {
      isActive: boolean;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'UpdateRestaurantStatusByAdmin',
      {
        restaurantId: params.restaurantId,
        isActive: body.isActive,
      },
    );
    if (!result.ok) return mapBrandError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
