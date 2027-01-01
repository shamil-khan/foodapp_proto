import type { Context } from 'hono';
import type { CreateBrandBranchCommand } from '@/brand/application/branches/create-brand-branch-command-handler';
import type { CreateBrandByAdminCommand } from '@/brand/application/branches/create-brand-by-admin-command-handler';
import type { DeactivateBranchCommand } from '@/brand/application/branches/deactivate-branch-command-handler';
import type { BrandRecoveryKeyDto } from '@/brand/application/branches/get-brand-recovery-key-query-handler';
import type { AdminBrandSummaryDto } from '@/brand/application/branches/list-admin-brands-query-handler';
import type { BrandBranchSummaryDto } from '@/brand/application/branches/list-brand-branches-query-handler';
import type { StorefrontBrandDto } from '@/brand/application/branches/list-brands-query-handler';
import type { RelocateBranchCommand } from '@/brand/application/branches/relocate-branch-command-handler';
import type { ReviewTakeawayWhitelistCommand } from '@/brand/application/branches/review-takeaway-whitelist-command-handler';
import type { UpdateBranchOperationalStatusCommand } from '@/brand/application/branches/update-branch-operational-status-command-handler';
import type { UpdateBranchSettingsCommand } from '@/brand/application/branches/update-branch-settings-command-handler';
import type { RegisterBrandCommand } from '@/brand/application/onboarding/register-brand-command-handler';
import type { RequestBrandOnboardingOtpCommand } from '@/brand/application/onboarding/request-brand-onboarding-otp-command-handler';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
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

  constructor(commandBus: CommandBus, queryBus: QueryBus) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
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

  async requestBrandOnboardingOtp(
    c: Context<AppEnv>,
    body: Omit<RequestBrandOnboardingOtpCommand, '_resultType'>,
  ) {
    const result = await this.commandBus.dispatch('RequestBrandOnboardingOtp', body);
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  async registerBrand(c: Context<AppEnv>, body: Omit<RegisterBrandCommand, '_resultType'>) {
    const forwardedFor = c.req.header('x-forwarded-for');
    const acceptedIp = forwardedFor ? forwardedFor.split(',')[0]?.trim() : undefined;
    const acceptedUserAgent = c.req.header('user-agent') ?? null;
    const result = await this.commandBus.dispatch('RegisterBrand', {
      otpRequestId: body.otpRequestId,
      otpCode: body.otpCode,
      skipOtpForAdmin: body.skipOtpForAdmin,
      brandName: body.brandName,
      handle: body.handle,
      brandType: body.brandType,
      legalEntityName: body.legalEntityName,
      companyRegistrationNumber: body.companyRegistrationNumber,
      countryCode: body.countryCode,
      currencyCode: body.currencyCode,
      logoUrl: body.logoUrl,
      description: body.description,
      enableCustomerDiscounts: body.enableCustomerDiscounts,
      isVatRegistered: body.isVatRegistered,
      vatNumber: body.vatNumber,
      billingEmail: body.billingEmail,
      referralPartnerCode: body.referralPartnerCode,
      selectedGatewayCode: body.selectedGatewayCode,
      payoutAccountId: body.payoutAccountId,
      planId: body.planId,
      billingCycle: body.billingCycle,
      addonModuleKeys: body.addonModuleKeys,
      paymentMethodToken: body.paymentMethodToken,
      termsAcceptedVersion: body.termsAcceptedVersion,
      acceptedIp,
      acceptedUserAgent,
      branchName: body.branchName,
      branchKey: body.branchKey,
      city: body.city,
      county: body.county,
      servesOnline: body.servesOnline,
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
      dropPointConfig: body.dropPointConfig,
      ownerName: body.ownerName,
      ownerEmail: body.ownerEmail,
      ownerPhone: body.ownerPhone,
      ownerPassword: body.ownerPassword,
    });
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

  async updateBrandSettings(
    c: Context<AppEnv>,
    body: {
      enableCustomerDiscounts: boolean;
    },
  ) {
    const res = await this.commandBus.dispatch('UpdateBrandSettings', {
      enableCustomerDiscounts: body.enableCustomerDiscounts,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async getBrandRecoveryKey(c: Context<AppEnv>) {
    try {
      const data: BrandRecoveryKeyDto = await this.queryBus.ask('GetBrandRecoveryKey', {});
      return c.json(data, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async rotateBrandRecoveryKey(
    c: Context<AppEnv>,
    body: {
      auditReason: string;
    },
  ) {
    const res = await this.commandBus.dispatch('RotateBrandRecoveryKey', {
      auditReason: body.auditReason,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async listBrandBranches(c: Context<AppEnv>, query: ListBrandBranchesHttpQuery) {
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
    const brandId = body.brandId ?? getAmbientRequest().brandId;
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
      catalogSelectionMode: body.catalogSelectionMode,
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

  async relocateBranch(
    c: Context<AppEnv>,
    params: BranchIdRouteParams,
    body: Omit<RelocateBranchCommand, '_resultType' | 'brandId' | 'branchId'>,
  ) {
    const brandId = getAmbientRequest().brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }
    const result = await this.commandBus.dispatch('RelocateBranch', {
      brandId,
      branchId: params.branchId,
      city: body.city,
      county: body.county,
      postcodeSector: body.postcodeSector,
      streetAddress: body.streetAddress,
      areaLocality: body.areaLocality,
      latitude: body.latitude,
      longitude: body.longitude,
      auditReason: body.auditReason,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  async deactivateBranch(
    c: Context<AppEnv>,
    params: BranchIdRouteParams,
    body: Omit<DeactivateBranchCommand, '_resultType' | 'brandId' | 'branchId'>,
  ) {
    const brandId = getAmbientRequest().brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }
    const result = await this.commandBus.dispatch('DeactivateBranch', {
      brandId,
      branchId: params.branchId,
      auditReason: body.auditReason,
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
      catalogSelectionMode: body.catalogSelectionMode,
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
