import type { TenantPermission } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError, type Result } from '@/core/domain/result';
import type {
  CustomerPreferencesSnapshotDto,
  IpGeoLocationDto,
} from '@/iam/application/customer-preferences-handlers';
import type { BrandStaffItemDto } from '@/iam/application/prototype-auth-staff-handlers';
import type { ActiveActorProfileDto } from '@/iam/application/queries';
import type { DirectPermissionRuleInput } from '@/iam/application/role-commands';
import type {
  AssignableRightsResponseDto,
  StaffRoleWithRightsDto,
} from '@/iam/application/role-queries';
import type {
  CustomerSessionClaims,
  PlatformStaffSessionClaims,
  PosStaffSessionClaims,
} from '@/iam/domain/auth-actor';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';

function mapIamError(c: Context<AppEnv>, error: DomainError) {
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

export class IamController {
  private readonly posTokenService = new PosTokenService();
  private readonly appUserTokenService = new AppUserTokenService();
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async loginCustomerPhone(
    c: Context<AppEnv>,
    body: {
      phoneNumber: string;
      name?: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<CustomerSessionClaims, DomainError>>(
      'LoginCustomerPhone',
      body,
    );
    if (!result.ok) return mapIamError(c, result.error);

    const token = await this.appUserTokenService.issueUserToken({
      userId: result.value.customerId,
      actorSource: 'CUSTOMER',
      email: `${result.value.phoneNumber.replace(/[^0-9]/g, '')}@phone.foodapp.local`,
      name: result.value.name,
    });
    return c.json(
      {
        success: true as const,
        token,
        customer: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
        },
      },
      200,
    );
  }

  async loginPlatformAdmin(
    c: Context<AppEnv>,
    body: {
      email: string;
      password: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<PlatformStaffSessionClaims, DomainError>>(
      'LoginPlatformAdmin',
      body,
    );
    if (!result.ok) return mapIamError(c, result.error);

    const token = await this.appUserTokenService.issueUserToken({
      userId: result.value.platformStaffId,
      actorSource: 'PLATFORM_STAFF',
      email: result.value.email,
      name: result.value.name,
    });
    return c.json(
      {
        success: true as const,
        token,
        admin: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
        },
      },
      200,
    );
  }

  async listPosStaff(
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

    try {
      const staff = await this.queryBus.ask<BrandStaffItemDto[]>('ListPosStaff', {
        restaurantId,
      });
      return c.json(
        {
          staff,
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapIamError(c, error);
      throw error;
    }
  }

  async createPosStaff(
    c: Context<AppEnv>,
    body: {
      restaurantId?: string;
      name: string;
      username: string;
      password: string;
      branchId: string;
      roleId: string;
    },
  ) {
    const restaurantId = body.restaurantId ?? this.request.restaurantId;
    if (!restaurantId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'restaurantId is required',
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch<
      Result<
        {
          staffId: string;
          username: string;
        },
        DomainError
      >
    >('CreatePosStaff', {
      ...body,
      restaurantId,
    });
    if (!result.ok) return mapIamError(c, result.error);
    return c.json(result.value, 201);
  }

  async loginPosStaff(
    c: Context<AppEnv>,
    body: {
      brandHandle: string;
      identifier?: string;
      email?: string;
      password: string;
      branchId?: string;
    },
  ) {
    // bottom marker
    const result = await this.commandBus.dispatch<Result<PosStaffSessionClaims, DomainError>>(
      'LoginPosStaff',
      body,
    );
    if (!result.ok) return mapIamError(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(
      {
        success: true as const,
        token,
        staff: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
          assignedBranches: [
            ...result.value.assignedBranches,
          ],
        },
      },
      200,
    );
  }

  async switchPosBranch(
    c: Context<AppEnv>,
    body: {
      targetBranchId: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<PosStaffSessionClaims, DomainError>>(
      'SwitchPosBranch',
      body,
    );
    if (!result.ok) return mapIamError(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(
      {
        success: true as const,
        token,
        staff: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
          assignedBranches: [
            ...result.value.assignedBranches,
          ],
        },
      },
      200,
    );
  }

  logoutPosStaff(c: Context<AppEnv>) {
    this.posTokenService.clearShiftSession(c);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async getCurrentActor(c: Context<AppEnv>) {
    const profile = await this.queryBus.ask<ActiveActorProfileDto | null>('GetCurrentActor', {});
    if (!profile) {
      return c.json(
        {
          error: 'Not authenticated',
        },
        401,
      );
    }

    return c.json(
      {
        actor: {
          ...profile,
          roleId: this.request.roleId,
          permissions: [
            ...this.request.permissions,
          ],
        },
      },
      200,
    );
  }

  async listAssignablePermissions(c: Context<AppEnv>) {
    try {
      const data = await this.queryBus.ask<AssignableRightsResponseDto>(
        'GetAssignablePermissions',
        {},
      );
      return c.json(
        {
          rights: [
            ...data.rights,
          ],
          catalog: [
            ...data.catalog,
          ] as unknown as Record<string, unknown>[],
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapIamError(c, error);
      throw error;
    }
  }

  async listStaffRoles(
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

    try {
      const roles = await this.queryBus.ask<StaffRoleWithRightsDto[]>('GetRestaurantStaffRoles', {
        restaurantId,
      });
      return c.json(
        {
          roles,
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapIamError(c, error);
      throw error;
    }
  }

  async createStaffRole(
    c: Context<AppEnv>,
    body: {
      restaurantId?: string;
      name: string;
      description?: string;
      permissions: TenantPermission[];
    },
  ) {
    const restaurantId = body.restaurantId ?? this.request.restaurantId;
    if (!restaurantId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'restaurantId is required',
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch<
      Result<
        {
          roleId: string;
          name: string;
          permissions: TenantPermission[];
        },
        DomainError
      >
    >('CreateStaffRole', {
      restaurantId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!result.ok) return mapIamError(c, result.error);
    return c.json(result.value, 201);
  }

  async updateStaffRole(
    c: Context<AppEnv>,
    params: {
      roleId: string;
    },
    body: {
      name?: string;
      description?: string | null;
      permissions: TenantPermission[];
    },
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>('UpdateStaffRole', {
      roleId: params.roleId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!result.ok) return mapIamError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deleteStaffRole(
    c: Context<AppEnv>,
    params: {
      roleId: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteStaffRole', {
      roleId: params.roleId,
    });
    if (!result.ok) return mapIamError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async assignStaffBranchAccess(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
    body: {
      branchId?: string;
      roleId: string;
      directPermissions?: TenantPermission[];
      directRules?: DirectPermissionRuleInput[];
      isPrimary?: boolean;
    },
  ) {
    const branchId = body.branchId ?? this.request.branchId;
    if (!branchId) {
      return c.json(
        {
          code: 'MISSING_BRANCH',
          error: 'branchId is required',
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch<Result<void, DomainError>>(
      'AssignStaffBranchAccess',
      {
        staffId: params.staffId,
        branchId,
        roleId: body.roleId,
        directPermissions: body.directPermissions,
        directRules: body.directRules,
        isPrimary: body.isPrimary,
      },
    );
    if (!result.ok) return mapIamError(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async resolveIpGeo(c: Context<AppEnv>) {
    const geo = await this.queryBus.ask<IpGeoLocationDto>('ResolveIpGeoLocation', {
      forwardedCity: c.req.header('cf-ipcity') ?? c.req.header('x-vercel-ip-city'),
      forwardedCountry: c.req.header('cf-ipcountry') ?? c.req.header('x-vercel-ip-country'),
    });
    return c.json(geo, 200);
  }

  async getCustomerPreferences(c: Context<AppEnv>) {
    const res = await this.queryBus.ask<Result<CustomerPreferencesSnapshotDto, DomainError>>(
      'GetCustomerPreferences',
      {},
    );
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(res.value as unknown as Record<string, unknown>, 200);
  }

  async createCustomerAddress(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          addressId: string;
        },
        DomainError
      >
    >('CreateCustomerAddress', body);
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(res.value, 201);
  }

  async deleteCustomerAddress(
    c: Context<AppEnv>,
    params: {
      addressId: string;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteCustomerAddress', {
      addressId: params.addressId,
    });
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async saveCustomerSearch(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>(
      'SaveCustomerSearch',
      body,
    );
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async toggleCustomerFavorite(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          favorited: boolean;
        },
        DomainError
      >
    >('ToggleCustomerFavorite', body);
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(res.value, 200);
  }

  async syncGuestCustomerData(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>(
      'SyncGuestCustomerData',
      body,
    );
    if (!res.ok) return mapIamError(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
