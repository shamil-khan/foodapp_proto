import type { Permission } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { ActiveActorProfileDto } from '@/iam/application/auth/get-current-actor-query-handler';
import type { PlatformRoleSummaryDto } from '@/iam/application/platform-roles/list-platform-roles-query-handler';
import type {
  CustomerSessionClaims,
  PlatformStaffSessionClaims,
  PosStaffSessionClaims,
  StaffAssignedBranchDto,
} from '@/iam/domain/auth-actor';
import { resolvePosHostBrandHandle } from '@/iam/domain/terminal-pairing';
import { PosTerminalCookieService } from '@/iam/infrastructure/pos-terminal-cookie';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';
import type { TerminalActiveStaffTracker } from '@/iam/infrastructure/terminal-active-staff-tracker';
import { PLATFORM_PERMISSION_REGISTRY } from '@/iam/services/auth/iam-auth-schemas';

export interface CustomerPhoneAuthHttpDto {
  readonly success: true;
  readonly token: string;
  readonly customer: {
    readonly customerId: string;
    readonly phoneNumber: string;
    readonly name: string;
    readonly permissions: Permission[];
  };
}

export interface PlatformAdminAuthHttpDto {
  readonly success: true;
  readonly token: string;
  readonly admin: {
    readonly platformStaffId: string;
    readonly email: string;
    readonly name: string;
    readonly permissions: Permission[];
  };
}

export interface PosStaffAuthHttpDto {
  readonly success: true;
  readonly token: string;
  readonly staff: {
    readonly staffId: string;
    readonly brandId: string;
    readonly brandHandle: string;
    readonly activeBranchId: string;
    readonly activeBranchKey: string;
    readonly roleId: string;
    readonly roleName: string;
    readonly name: string;
    readonly email: string;
    readonly permissions: Permission[];
    readonly assignedBranches: StaffAssignedBranchDto[];
  };
}

export interface CurrentActorHttpDto {
  readonly actor: ActiveActorProfileDto & {
    readonly roleId?: string;
    readonly permissions: Permission[];
  };
}

// HTTP adapter for customer phone login, platform admin login, POS staff login, and actor profile
export class IamAuthController {
  private readonly deviceCookieService = new PosTerminalCookieService();
  private readonly posTokenService = new PosTokenService();
  private readonly appUserTokenService = new AppUserTokenService();
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly activeStaffTracker?: TerminalActiveStaffTracker;

  constructor(
    commandBus: CommandBus,
    queryBus: QueryBus,
    activeStaffTracker?: TerminalActiveStaffTracker,
  ) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.activeStaffTracker = activeStaffTracker;
  }

  // Serializes POS staff session claims explicitly without spread operators
  private formatPosAuthResponse(token: string, claims: PosStaffSessionClaims): PosStaffAuthHttpDto {
    return {
      success: true,
      token,
      staff: {
        staffId: claims.staffId,
        brandId: claims.brandId,
        brandHandle: claims.brandHandle,
        activeBranchId: claims.activeBranchId,
        activeBranchKey: claims.activeBranchKey,
        roleId: claims.roleId,
        roleName: claims.roleName,
        name: claims.name,
        email: claims.email,
        permissions: Array.from(claims.permissions),
        assignedBranches: Array.from(claims.assignedBranches),
      },
    };
  }

  async loginCustomerPhone(
    c: Context<AppEnv>,
    body: {
      phoneNumber: string;
      name?: string;
    },
  ) {
    const result = await this.commandBus.dispatch('LoginCustomerPhone', {
      phoneNumber: body.phoneNumber,
      name: body.name,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const claims: CustomerSessionClaims = result.value;
    const token = await this.appUserTokenService.issueUserToken({
      userId: claims.customerId,
      actorSource: 'CUSTOMER',
      email: claims.email,
      name: claims.name,
    });
    const responseBody: CustomerPhoneAuthHttpDto = {
      success: true,
      token,
      customer: {
        customerId: claims.customerId,
        phoneNumber: claims.phoneNumber,
        name: claims.name,
        permissions: Array.from(claims.permissions),
      },
    };
    return c.json(responseBody, 200);
  }

  async loginPlatformAdmin(
    c: Context<AppEnv>,
    body: {
      email: string;
      password: string;
    },
  ) {
    const result = await this.commandBus.dispatch('LoginPlatformAdmin', {
      email: body.email,
      password: body.password,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const claims: PlatformStaffSessionClaims = result.value;
    const token = await this.appUserTokenService.issueUserToken({
      userId: claims.platformStaffId,
      actorSource: 'PLATFORM_STAFF',
      email: claims.email,
      name: claims.name,
    });
    const responseBody: PlatformAdminAuthHttpDto = {
      success: true,
      token,
      admin: {
        platformStaffId: claims.platformStaffId,
        email: claims.email,
        name: claims.name,
        permissions: Array.from(claims.permissions),
      },
    };
    return c.json(responseBody, 200);
  }

  async loginPosStaff(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      identifier?: string;
      email?: string;
      password: string;
      branchId?: string;
    },
  ) {
    const hostHeader = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? null;
    const hostHandle = resolvePosHostBrandHandle(hostHeader);
    const resolvedBrandHandle = hostHandle ?? body.brandHandle?.trim().toLowerCase();

    if (!resolvedBrandHandle) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'POS subdomain (pos-{brand}.localhost) or brandHandle is required.',
        },
        400,
      );
    }

    if (hostHandle && body.brandHandle && hostHandle !== body.brandHandle.trim().toLowerCase()) {
      return c.json(
        {
          code: 'TENANT_MISMATCH',
          error: 'Requested brandHandle does not match the POS subdomain.',
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch('LoginPosStaff', {
      brandHandle: resolvedBrandHandle,
      identifier: body.identifier,
      email: body.email,
      password: body.password,
      branchId: body.branchId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    const rawDeviceToken = this.deviceCookieService.getDeviceToken(c);
    if (rawDeviceToken && this.activeStaffTracker) {
      const deviceCtx = await this.queryBus.ask('ResolveTerminalContext', {
        hostHeader,
        rawDeviceToken,
      });
      if (deviceCtx.status === 'PAIRED') {
        await this.activeStaffTracker.recordSignIn(deviceCtx.deviceId, {
          staffId: result.value.staffId,
          fullName: result.value.name,
          roleName: result.value.roleName,
          staffCode: null,
          signedInAt: new Date().toISOString(),
        });
      }
    }
    return c.json(this.formatPosAuthResponse(token, result.value), 200);
  }

  async switchPosBranch(
    c: Context<AppEnv>,
    body: {
      targetBranchId: string;
    },
  ) {
    const result = await this.commandBus.dispatch('SwitchPosBranch', {
      targetBranchId: body.targetBranchId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(this.formatPosAuthResponse(token, result.value), 200);
  }

  async logoutPosStaff(c: Context<AppEnv>) {
    const rawDeviceToken = this.deviceCookieService.getDeviceToken(c);
    if (rawDeviceToken && this.activeStaffTracker) {
      const hostHeader = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? null;
      const deviceCtx = await this.queryBus.ask('ResolveTerminalContext', {
        hostHeader,
        rawDeviceToken,
      });
      if (deviceCtx.status === 'PAIRED') {
        await this.activeStaffTracker.clearDevice(deviceCtx.deviceId);
      }
    }
    this.posTokenService.clearShiftSession(c);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async listPlatformStaff(c: Context<AppEnv>) {
    try {
      const staff = await this.queryBus.ask('ListPlatformStaff', {});
      return c.json(
        {
          staff: Array.from(staff),
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async listPlatformRoles(c: Context<AppEnv>) {
    try {
      const roles: PlatformRoleSummaryDto[] = await this.queryBus.ask('ListPlatformRoles', {});
      return c.json(
        {
          roles,
          registry: PLATFORM_PERMISSION_REGISTRY,
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async createPlatformRole(
    c: Context<AppEnv>,
    body: {
      name: string;
      description?: string | null;
      permissions: string[];
    },
  ) {
    const res = await this.commandBus.dispatch('CreatePlatformRole', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async updatePlatformRole(
    c: Context<AppEnv>,
    params: {
      roleId: string;
    },
    body: {
      name?: string;
      description?: string | null;
      permissions: string[];
    },
  ) {
    const res = await this.commandBus.dispatch('UpdatePlatformRole', {
      roleId: params.roleId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deletePlatformRole(
    c: Context<AppEnv>,
    params: {
      roleId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeletePlatformRole', {
      roleId: params.roleId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async assignPlatformStaffRole(
    c: Context<AppEnv>,
    params: {
      userId: string;
    },
    body: {
      platformStaffRoleId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('AssignPlatformStaffRole', {
      userId: params.userId,
      platformStaffRoleId: body.platformStaffRoleId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async getCurrentActor(c: Context<AppEnv>) {
    const profile = await this.queryBus.ask('GetCurrentActor', {});
    if (!profile) {
      return c.json(
        {
          error: 'Not authenticated',
        },
        401,
      );
    }

    const responseBody: CurrentActorHttpDto = {
      actor: {
        id: profile.id,
        source: profile.source,
        name: profile.name,
        fullName: profile.fullName,
        preferredName: profile.preferredName,
        email: profile.email,
        roleName: profile.roleName,
        brandId: profile.brandId,
        branchId: profile.branchId,
        roleId: getAmbientRequest().roleId,
        permissions: Array.from(getAmbientRequest().permissions),
      },
    };
    return c.json(responseBody, 200);
  }
}
