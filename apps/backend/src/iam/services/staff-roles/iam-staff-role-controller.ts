import type { TenantPermission } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { DirectPermissionRuleInput } from '@/iam/application/staff-roles/assign-staff-branch-access-command-handler';
import type { BrandStaffAssignmentDto } from '@/iam/application/staff-roles/list-pos-staff-query-handler';

export interface PosStaffHttpItemDto {
  readonly id: string;
  readonly name: string;
  readonly staffCode: string | null;
  readonly hasPinConfigured: boolean;
  readonly username: string | null;
  readonly email: string | null;
  readonly phoneNumber: string | null;
  readonly roleId: string | null;
  readonly assignments: BrandStaffAssignmentDto[];
}

export interface PosStaffListHttpDto {
  readonly staff: PosStaffHttpItemDto[];
}

export interface StaffRoleHttpItemDto {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly isSystemRole: boolean;
  readonly permissions: TenantPermission[];
}

export interface StaffRolesListHttpDto {
  readonly roles: StaffRoleHttpItemDto[];
}

// HTTP adapter for brand RBAC roles, assignable rights catalog, and POS staff management
export class IamStaffRoleController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async listPosStaff(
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

    try {
      const staff = await this.queryBus.ask('ListPosStaff', {
        brandId,
      });
      const responseBody: PosStaffListHttpDto = {
        staff: staff.map((s) => ({
          id: s.id,
          name: s.name,
          staffCode: s.staffCode,
          hasPinConfigured: s.hasPinConfigured,
          username: s.username,
          email: s.email,
          phoneNumber: s.phoneNumber,
          roleId: s.roleId,
          assignments: Array.from(s.assignments),
        })),
      };
      return c.json(responseBody, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async createPosStaff(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      name: string;
      username: string;
      password: string;
      staffCode?: string;
      pin?: string;
      branchId: string;
      roleId: string;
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

    const result = await this.commandBus.dispatch('CreatePosStaff', {
      brandId,
      name: body.name,
      username: body.username,
      password: body.password,
      staffCode: body.staffCode,
      pin: body.pin,
      branchId: body.branchId,
      roleId: body.roleId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async listAssignablePermissions(c: Context<AppEnv>) {
    try {
      const data = await this.queryBus.ask('GetAssignablePermissions', {});
      return c.json(
        {
          rights: Array.from(data.rights),
          catalog: Array.from(data.catalog),
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async listStaffRoles(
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

    try {
      const roles = await this.queryBus.ask('GetBrandStaffRoles', {
        brandId,
      });
      const responseBody: StaffRolesListHttpDto = {
        roles: roles.map((r) => ({
          id: r.id,
          brandId: r.brandId,
          name: r.name,
          description: r.description,
          isSystemRole: r.isSystemRole,
          permissions: Array.from(r.permissions),
        })),
      };
      return c.json(responseBody, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async createStaffRole(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      name: string;
      description?: string;
      permissions: TenantPermission[];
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

    const result = await this.commandBus.dispatch('CreateStaffRole', {
      brandId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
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
    const result = await this.commandBus.dispatch('UpdateStaffRole', {
      roleId: params.roleId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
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
    const result = await this.commandBus.dispatch('DeleteStaffRole', {
      roleId: params.roleId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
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

    const result = await this.commandBus.dispatch('AssignStaffBranchAccess', {
      staffId: params.staffId,
      branchId,
      roleId: body.roleId,
      directPermissions: body.directPermissions,
      directRules: body.directRules,
      isPrimary: body.isPrimary,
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
