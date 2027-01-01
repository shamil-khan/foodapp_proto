import type { BrandOwnerPermission, BrandPermission } from '@foodapp/db';
import '@/iam/di/slices/iam-roles-slice';
import '@/iam/di/slices/iam-staff-slice';
import type { Context } from 'hono';
import type { FileStoragePort } from '@/config/storage';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { DirectPermissionRuleInput } from '@/iam/application/staff-roles/assign-staff-branch-access-command-handler';
import type {
  StaffDirectRuleSummaryDto,
  StaffIdProofItemDto,
  StaffProfileSummaryDto,
} from '@/iam/application/staff-roles/list-pos-staff-query-handler';
import type { StaffIdProofInput } from '@/iam/domain/iam-events';

export interface PosStaffHttpAssignmentDto {
  readonly branchId: string;
  readonly roleId: string;
  readonly isPrimary: boolean;
  readonly directRules: StaffDirectRuleSummaryDto[];
}

export interface PosStaffHttpItemDto {
  readonly id: string;
  readonly staffCode: string | null;
  readonly hasPinConfigured: boolean;
  readonly username: string | null;
  readonly roleId: string | null;
  readonly isOwner: boolean;
  readonly isBrandAdmin: boolean;
  readonly isSuspended: boolean;
  readonly suspendedAt: string | null;
  readonly suspensionReason: string | null;
  readonly profile: StaffProfileSummaryDto;
  readonly idProofs: StaffIdProofItemDto[];
  readonly assignments: PosStaffHttpAssignmentDto[];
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
  readonly permissions: BrandOwnerPermission[];
}

export interface StaffRolesListHttpDto {
  readonly roles: StaffRoleHttpItemDto[];
}

interface StaffIdProofPatchFields {
  readonly idProofName1?: string | null;
  readonly idProofValue1?: string | null;
  readonly idProofName2?: string | null;
  readonly idProofValue2?: string | null;
  readonly idProofName3?: string | null;
  readonly idProofValue3?: string | null;
  readonly idProofName4?: string | null;
  readonly idProofValue4?: string | null;
  readonly idProofName5?: string | null;
  readonly idProofValue5?: string | null;
}

// Translates individual HTTP idProofName1..5 / idProofValue1..5 fields into a sparse positional array
function buildPositionalIdProofs(
  body: StaffIdProofPatchFields,
): readonly (StaffIdProofInput | undefined)[] | undefined {
  const pairs: readonly (readonly [
    string | null | undefined,
    string | null | undefined,
  ])[] = [
    [
      body.idProofName1,
      body.idProofValue1,
    ],
    [
      body.idProofName2,
      body.idProofValue2,
    ],
    [
      body.idProofName3,
      body.idProofValue3,
    ],
    [
      body.idProofName4,
      body.idProofValue4,
    ],
    [
      body.idProofName5,
      body.idProofValue5,
    ],
  ];

  let hasAny = false;
  const result = pairs.map(([name, value]) => {
    if (name === undefined && value === undefined) return undefined;
    hasAny = true;
    return {
      name,
      value,
    };
  });

  return hasAny ? result : undefined;
}

// HTTP adapter for brand RBAC roles, assignable rights catalog, and POS staff management
export class IamStaffRoleController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly fileStorage: FileStoragePort;

  constructor(commandBus: CommandBus, queryBus: QueryBus, fileStorage: FileStoragePort) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.fileStorage = fileStorage;
  }

  async listPosStaff(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
      includeSuspended?: 'true' | 'false';
    },
  ) {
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

    try {
      const staff = await this.queryBus.ask('ListPosStaff', {
        brandId,
        includeSuspended: query.includeSuspended === 'true',
      });

      const responseBody: PosStaffListHttpDto = {
        staff: staff.map((s) => ({
          id: s.id,
          staffCode: s.staffCode,
          hasPinConfigured: s.hasPinConfigured,
          username: s.username,
          roleId: s.roleId,
          isOwner: s.isOwner,
          isBrandAdmin: s.isBrandAdmin,
          isSuspended: s.isSuspended,
          suspendedAt: s.suspendedAt,
          suspensionReason: s.suspensionReason,
          profile: {
            fullName: s.profile.fullName,
            preferredName: s.profile.preferredName,
            email: s.profile.email,
            primaryPhone: s.profile.primaryPhone,
            secondaryPhone: s.profile.secondaryPhone,
            whatsappNumber: s.profile.whatsappNumber,
            primaryAddress: s.profile.primaryAddress,
            secondaryAddress: s.profile.secondaryAddress,
            avatarUrl: s.profile.avatarUrl,
            designation: s.profile.designation,
          },
          idProofs: s.idProofs.map((p) => ({
            name: p.name,
            value: p.value,
          })),
          assignments: s.assignments.map((a) => ({
            branchId: a.branchId,
            roleId: a.roleId,
            isPrimary: a.isPrimary,
            directRules: Array.from(a.directRules),
          })),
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
      fullName: string;
      preferredName?: string | null;
      username: string;
      password: string;
      email?: string | null;
      primaryPhone?: string | null;
      secondaryPhone?: string | null;
      whatsappNumber?: string | null;
      primaryAddress?: string | null;
      secondaryAddress?: string | null;
      avatarUrl?: string | null;
      staffCode?: string;
      pin?: string;
      branchId: string;
      roleId: string;
      designation?: string | null;
    } & StaffIdProofPatchFields,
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

    const result = await this.commandBus.dispatch('CreatePosStaff', {
      brandId,
      fullName: body.fullName,
      preferredName: body.preferredName,
      username: body.username,
      email: body.email,
      primaryPhone: body.primaryPhone,
      secondaryPhone: body.secondaryPhone,
      whatsappNumber: body.whatsappNumber,
      password: body.password,
      staffCode: body.staffCode,
      pin: body.pin,
      branchId: body.branchId,
      roleId: body.roleId,
      primaryAddress: body.primaryAddress,
      secondaryAddress: body.secondaryAddress,
      avatarUrl: body.avatarUrl,
      idProofs: buildPositionalIdProofs(body),
      designation: body.designation,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async updatePosStaffProfile(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
    body: {
      fullName?: string;
      preferredName?: string | null;
      email?: string | null;
      primaryPhone?: string | null;
      secondaryPhone?: string | null;
      whatsappNumber?: string | null;
      primaryAddress?: string | null;
      secondaryAddress?: string | null;
      avatarUrl?: string | null;
      designation?: string | null;
    } & StaffIdProofPatchFields,
  ) {
    const result = await this.commandBus.dispatch('UpdatePosStaffProfile', {
      staffId: params.staffId,
      fullName: body.fullName,
      preferredName: body.preferredName,
      email: body.email,
      primaryPhone: body.primaryPhone,
      secondaryPhone: body.secondaryPhone,
      whatsappNumber: body.whatsappNumber,
      primaryAddress: body.primaryAddress,
      secondaryAddress: body.secondaryAddress,
      avatarUrl: body.avatarUrl,
      idProofs: buildPositionalIdProofs(body),
      designation: body.designation,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async uploadStaffDocument(c: Context<AppEnv>) {
    const formBody = await c.req.parseBody();
    const rawFile = formBody.file;

    if (!(rawFile instanceof File)) {
      return c.json(
        {
          code: 'MISSING_FILE',
          error: 'Multipart field "file" is required.',
        },
        400,
      );
    }

    const saved = await this.fileStorage.uploadStaffFile(rawFile);
    if (!saved.ok) return mapDomainErrorToHttp(c, saved.error);
    return c.json(saved.value, 201);
  }

  async deleteStaffDocument(
    c: Context<AppEnv>,
    body: {
      url: string;
    },
  ) {
    await this.fileStorage.deleteStaffFile(body.url);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async listAssignablePermissions(c: Context<AppEnv>) {
    try {
      const data = await this.queryBus.ask('GetAssignablePermissions', {
        brandId: getAmbientRequest().brandId ?? undefined,
      });
      return c.json(
        {
          permissions: Array.from(data.permissions),
          riskPolicies: Array.from(data.riskPolicies),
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
      permissions: BrandPermission[];
      consentAcknowledged?: boolean;
      auditReason?: string;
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

    const result = await this.commandBus.dispatch('CreateStaffRole', {
      brandId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
      consentAcknowledged: body.consentAcknowledged,
      auditReason: body.auditReason,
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
      permissions: BrandPermission[];
      consentAcknowledged?: boolean;
      auditReason?: string | null;
    },
  ) {
    const result = await this.commandBus.dispatch('UpdateStaffRole', {
      roleId: params.roleId,
      name: body.name,
      description: body.description,
      permissions: body.permissions,
      consentAcknowledged: body.consentAcknowledged,
      auditReason: body.auditReason,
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
      directPermissions?: BrandPermission[];
      directRules?: DirectPermissionRuleInput[];
      isPrimary?: boolean;
      consentAcknowledged?: boolean;
      auditReason?: string;
    },
  ) {
    const branchId = body.branchId ?? getAmbientRequest().branchId;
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
      consentAcknowledged: body.consentAcknowledged,
      auditReason: body.auditReason,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async suspendPosStaff(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
    body: {
      suspensionReason: string;
    },
  ) {
    const result = await this.commandBus.dispatch('SuspendPosStaff', {
      staffId: params.staffId,
      suspensionReason: body.suspensionReason,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async offboardPosStaff(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
  ) {
    const result = await this.commandBus.dispatch('OffboardPosStaff', {
      staffId: params.staffId,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async reinstatePosStaff(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
    body?: {
      auditReason?: string;
    },
  ) {
    const result = await this.commandBus.dispatch('ReinstatePosStaff', {
      staffId: params.staffId,
      auditReason: body?.auditReason,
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
