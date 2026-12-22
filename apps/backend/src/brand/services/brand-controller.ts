import type { Context } from 'hono';
import type { CreateBrandBranchCommand } from '@/brand/application/branches/create-brand-branch-command-handler';
import type { CreateBrandByAdminCommand } from '@/brand/application/branches/create-brand-by-admin-command-handler';
import type { AdminBrandSummaryDto } from '@/brand/application/branches/list-admin-brands-query-handler';
import type { BrandBranchSummaryDto } from '@/brand/application/branches/list-brand-branches-query-handler';
import type { StorefrontBrandDto } from '@/brand/application/branches/list-brands-query-handler';
import type { ReviewTakeawayWhitelistCommand } from '@/brand/application/branches/review-takeaway-whitelist-command-handler';
import type { UpdateBranchOperationalStatusCommand } from '@/brand/application/branches/update-branch-operational-status-command-handler';
import type { UpdateBranchSettingsCommand } from '@/brand/application/branches/update-branch-settings-command-handler';
import type { RegisterBrandCommand } from '@/brand/application/onboarding/register-brand-command-handler';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

export interface BrandHandleRouteParams {
  readonly brand: string;
}

export interface BranchSlugRouteParams {
  readonly brand: string;
  readonly city: string;
  readonly branch: string;
}

export interface BranchIdRouteParams {
  readonly branchId: string;
}

export interface BrandIdRouteParams {
  readonly brandId: string;
}

export interface ListBrandBranchesHttpQuery {
  readonly brandId?: string;
}

export interface ListAdminBrandsHttpQuery {
  readonly search?: string;
}

export interface UpdateBrandStatusByAdminBody {
  readonly isActive: boolean;
}

export interface StorefrontBrandsListHttpDto {
  readonly brands: StorefrontBrandDto[];
}

export interface BrandBranchesListHttpDto {
  readonly branches: BrandBranchSummaryDto[];
}

export interface AdminBrandsListHttpDto {
  readonly brands: AdminBrandSummaryDto[];
}

// HTTP adapter translating validated Brand, Branch, and Admin requests onto CommandBus / QueryBus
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
      countryCode?: string;
      city?: string;
      county?: string;
      postcode?: string;
      onlineOnly?: 'true' | 'false';
      skip?: number;
      take?: number;
    },
  ) {
    const brands = await this.queryBus.ask('ListBrands', {
      search: query.search,
      countryCode: query.countryCode,
      city: query.city,
      county: query.county,
      postcode: query.postcode,
      onlineOnly: query.onlineOnly === 'true',
      skip: query.skip,
      take: query.take,
    });
    const responseBody: StorefrontBrandsListHttpDto = {
      brands,
    };
    return c.json(responseBody, 200);
  }

  async registerBrand(c: Context<AppEnv>, body: Omit<RegisterBrandCommand, '_resultType'>) {
    const result = await this.commandBus.dispatch('RegisterBrand', body);
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async resolveBrandByHandle(c: Context<AppEnv>, params: BrandHandleRouteParams) {
    const resolved = await this.queryBus.ask('ResolveBrandByHandle', {
      brandHandle: params.brand,
    });
    if (!resolved) {
      return c.json(
        {
          code: 'NOT_FOUND',
          error: 'Brand not found or suspended',
        },
        404,
      );
    }
    return c.json(resolved, 200);
  }

  async resolveBranchBySlug(c: Context<AppEnv>, params: BranchSlugRouteParams) {
    const resolved = await this.queryBus.ask('ResolveBranchBySlug', {
      brandHandle: params.brand,
      city: params.city,
      branch: params.branch,
    });
    if (!resolved) {
      return c.json(
        {
          code: 'NOT_FOUND',
          error: 'Branch not found',
        },
        404,
      );
    }
    return c.json(resolved, 200);
  }

  async listBrandBranches(c: Context<AppEnv>, query: ListBrandBranchesHttpQuery) {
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
    const branches = await this.queryBus.ask('ListBrandBranches', {
      brandId,
    });
    const responseBody: BrandBranchesListHttpDto = {
      branches,
    };
    return c.json(responseBody, 200);
  }

  async createBrandBranch(
    c: Context<AppEnv>,
    body: Omit<CreateBrandBranchCommand, '_resultType' | 'brandId'> & {
      brandId?: string;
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
    const result = await this.commandBus.dispatch('CreateBrandBranch', {
      brandId,
      name: body.name,
      branchKey: body.branchKey,
      city: body.city,
      county: body.county,
      servesOnline: body.servesOnline,
      kitchenType: body.kitchenType,
      postcodeSector: body.postcodeSector,
      streetAddress: body.streetAddress,
      areaLocality: body.areaLocality,
      latitude: body.latitude,
      longitude: body.longitude,
      contactPersonName: body.contactPersonName,
      contactPersonPhone: body.contactPersonPhone,
      contactPersonEmail: body.contactPersonEmail,
      supportsDineIn: body.supportsDineIn,
      supportsTakeaway: body.supportsTakeaway,
      supportsPlatformDelivery: body.supportsPlatformDelivery,
      menuSelectionMode: body.menuSelectionMode,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async updateBranchStatus(
    c: Context<AppEnv>,
    params: BranchIdRouteParams,
    body: Omit<UpdateBranchOperationalStatusCommand, '_resultType' | 'branchId'>,
  ) {
    const result = await this.commandBus.dispatch('UpdateBranchOperationalStatus', {
      branchId: params.branchId,
      operationalStatus: body.operationalStatus,
      reason: body.reason,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  async updateBranchSettings(
    c: Context<AppEnv>,
    params: BranchIdRouteParams,
    body: Omit<UpdateBranchSettingsCommand, '_resultType' | 'branchId'>,
  ) {
    const result = await this.commandBus.dispatch('UpdateBranchSettings', {
      branchId: params.branchId,
      county: body.county,
      servesOnline: body.servesOnline,
      supportsDineIn: body.supportsDineIn,
      supportsTakeaway: body.supportsTakeaway,
      supportsPlatformDelivery: body.supportsPlatformDelivery,
      homePickupPrivacyMode: body.homePickupPrivacyMode,
      dropPointConfig: body.dropPointConfig,
      menuSelectionMode: body.menuSelectionMode,
      scheduleConfig: body.scheduleConfig,
      contactPersonName: body.contactPersonName,
      contactPersonPhone: body.contactPersonPhone,
      contactPersonEmail: body.contactPersonEmail,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async reviewWhitelist(
    c: Context<AppEnv>,
    params: BranchIdRouteParams,
    body: Omit<ReviewTakeawayWhitelistCommand, '_resultType' | 'branchId'>,
  ) {
    const result = await this.commandBus.dispatch('ReviewTakeawayWhitelist', {
      branchId: params.branchId,
      customerUserId: body.customerUserId,
      decision: body.decision,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async listBrandsByAdmin(c: Context<AppEnv>, query: ListAdminBrandsHttpQuery) {
    const brands = await this.queryBus.ask('ListAdminBrands', query);
    const responseBody: AdminBrandsListHttpDto = {
      brands,
    };
    return c.json(responseBody, 200);
  }

  async createBrandByAdmin(
    c: Context<AppEnv>,
    body: Omit<CreateBrandByAdminCommand, '_resultType'>,
  ) {
    const result = await this.commandBus.dispatch('CreateBrandByAdmin', body);
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async updateBrandStatusByAdmin(
    c: Context<AppEnv>,
    params: BrandIdRouteParams,
    body: UpdateBrandStatusByAdminBody,
  ) {
    const result = await this.commandBus.dispatch('UpdateBrandStatusByAdmin', {
      brandId: params.brandId,
      isActive: body.isActive,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
