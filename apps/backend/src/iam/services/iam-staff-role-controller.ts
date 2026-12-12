import type { TenantPermission } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError, type Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { BrandStaffItemDto } from '@/iam/application/prototype-auth-staff-handlers';
import type { DirectPermissionRuleInput } from '@/iam/application/role-commands';
import type {
  AssignableRightsResponseDto,
  StaffRoleWithRightsDto,
} from '@/iam/application/role-queries';

/**
 * HTTP adapter for brand staff provisioning, custom PBAC role management,
 * and per-branch role/direct-rule assignments.
 */
export class IamStaffRoleController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  /**
   * Lists active staff members and branch role assignments for the active brand.
   */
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
      const staff = await this.queryBus.ask<BrandStaffItemDto[]>('ListPosStaff', {
        brandId,
      });
      return c.json(
        {
          staff: staff as unknown as Record<string, unknown>[],
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  /**
   * Provisions a new brand staff member and binds their initial branch role.
   */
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

    const result = await this.commandBus.dispatch<
      Result<
        {
          staffId: string;
          username: string;
          staffCode: string | null;
        },
        DomainError
      >
    >('CreatePosStaff', {
      ...body,
      brandId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  /**
   * Returns all assignable tenant permissions and grouped catalog metadata.
   */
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
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  /**
   * Lists predefined system roles and brand-specific custom roles with their permissions.
   */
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
      const roles = await this.queryBus.ask<StaffRoleWithRightsDto[]>('GetBrandStaffRoles', {
        brandId,
      });
      return c.json(
        {
          roles,
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  /**
   * Creates a custom brand role while enforcing anti-escalation delegation rules.
   */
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
      brandId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  /**
   * Updates a custom role's metadata and permission grants (system roles are locked).
   */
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
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Soft-deletes an unused custom role.
   */
  async deleteStaffRole(
    c: Context<AppEnv>,
    params: {
      roleId: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteStaffRole', {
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

  /**
   * Assigns a branch role and optional time-bounded ALLOW/DENY direct permission rules
   * to a staff member, invalidating cached branch permissions.
   */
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
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
