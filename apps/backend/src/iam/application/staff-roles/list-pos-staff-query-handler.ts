import {
  BRAND_ADMIN_ROLE_NAME,
  BRAND_OWNER_ROLE_NAME,
  type BrandPermission,
  BrandStaffTable,
  type PermissionEffect,
  StaffBranchAssignmentTable,
  StaffDirectPermissionTable,
  StaffRoleTable,
  sqlSelect,
} from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface StaffDirectRuleSummaryDto {
  readonly permission: BrandPermission;
  readonly effect: PermissionEffect;
}

export interface BrandStaffAssignmentDto {
  readonly branchId: string;
  readonly roleId: string;
  readonly isPrimary: boolean;
  readonly directRules: readonly StaffDirectRuleSummaryDto[];
}

// Standalone read-side HR/contact child DTO (decoupled from domain event payloads)
export interface StaffProfileSummaryDto {
  readonly fullName: string;
  readonly preferredName: string | null;
  readonly email: string | null;
  readonly primaryPhone: string | null;
  readonly secondaryPhone: string | null;
  readonly whatsappNumber: string | null;
  readonly primaryAddress: string | null;
  readonly secondaryAddress: string | null;
  readonly avatarUrl: string | null;
  readonly designation: string | null;
}

// Standalone read-side regional ID proof slot DTO
export interface StaffIdProofItemDto {
  readonly name: string | null;
  readonly value: string | null;
}

export interface BrandStaffItemDto {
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
  readonly idProofs: readonly StaffIdProofItemDto[];
  readonly assignments: readonly BrandStaffAssignmentDto[];
}

export interface ListPosStaffQuery extends Query<BrandStaffItemDto[]> {
  readonly brandId: string;
  readonly includeSuspended?: boolean;
}

// Lists active (and optionally suspended) staff members, composed profile/ID proof DTOs, governance flags, and branch assignments
export class ListPosStaffQueryHandler
  implements QueryHandler<ListPosStaffQuery, BrandStaffItemDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  private async loadDirectRulesByStaffBranch(
    staffIds: readonly string[],
  ): Promise<Map<string, StaffDirectRuleSummaryDto[]>> {
    const pCols = StaffDirectPermissionTable.cols;
    const pQ = sqlSelect(StaffDirectPermissionTable)
      .select([
        pCols.staffId,
        pCols.branchId,
        pCols.permission,
        pCols.effect,
      ])
      .whereIn(pCols.staffId, staffIds)
      .activeOnly()
      .compile();

    const permRows = await this.readRepo.findMany(pQ);
    const rulesByStaffBranch = new Map<string, StaffDirectRuleSummaryDto[]>();

    for (const p of permRows) {
      const key = `${p.staffId}:${p.branchId}`;
      const list = rulesByStaffBranch.get(key) ?? [];
      list.push({
        permission: p.permission as BrandPermission,
        effect: p.effect as PermissionEffect,
      });
      rulesByStaffBranch.set(key, list);
    }

    return rulesByStaffBranch;
  }

  private async loadOwnerAndAdminRoleIds(brandId: string): Promise<{
    readonly ownerRoleIds: Set<string>;
    readonly brandAdminRoleIds: Set<string>;
  }> {
    const rCols = StaffRoleTable.cols;
    const roleRows = await this.readRepo.findMany(
      sqlSelect(StaffRoleTable)
        .select([
          rCols.id,
          rCols.name,
        ])
        .whereEq(rCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );

    const ownerRoleIds = new Set<string>();
    const brandAdminRoleIds = new Set<string>();
    for (const r of roleRows) {
      if (r.name === BRAND_OWNER_ROLE_NAME) {
        ownerRoleIds.add(r.id);
      }
      if (r.name === BRAND_ADMIN_ROLE_NAME) {
        brandAdminRoleIds.add(r.id);
      }
    }

    return {
      ownerRoleIds,
      brandAdminRoleIds,
    };
  }

  async execute(query: ListPosStaffQuery): Promise<BrandStaffItemDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'staff:member:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const sCols = BrandStaffTable.cols;
    const sQ = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.fullName,
        sCols.preferredName,
        sCols.staffCode,
        sCols.pinHash,
        sCols.username,
        sCols.email,
        sCols.primaryPhone,
        sCols.secondaryPhone,
        sCols.whatsappNumber,
        sCols.roleId,
        sCols.primaryAddress,
        sCols.secondaryAddress,
        sCols.avatarUrl,
        sCols.designation,
        sCols.suspendedAt,
        sCols.suspensionReason,
        sCols.idProofName1,
        sCols.idProofValue1,
        sCols.idProofName2,
        sCols.idProofValue2,
        sCols.idProofName3,
        sCols.idProofValue3,
        sCols.idProofName4,
        sCols.idProofValue4,
        sCols.idProofName5,
        sCols.idProofValue5,
      ])
      .whereEq(sCols.brandId, query.brandId);

    sQ.activeOnly();
    if (!query.includeSuspended) {
      sQ.whereNull(sCols.suspendedAt);
    }

    const staffRows = await this.readRepo.findMany(sQ.orderBy(sCols.fullName, 'ASC').compile());
    if (staffRows.length === 0) return [];

    const aCols = StaffBranchAssignmentTable.cols;
    const aQ = sqlSelect(StaffBranchAssignmentTable)
      .select([
        aCols.staffId,
        aCols.branchId,
        aCols.staffRoleId,
        aCols.isPrimary,
      ])
      .whereIn(
        aCols.staffId,
        staffRows.map((s) => s.id),
      )
      .activeOnly()
      .compile();

    const staffIds = staffRows.map((s) => s.id);
    const [assignRows, rulesByStaffBranch, ownerAndAdminRoleIds] = await Promise.all([
      this.readRepo.findMany(aQ),
      this.loadDirectRulesByStaffBranch(staffIds),
      this.loadOwnerAndAdminRoleIds(query.brandId),
    ]);

    const assignByStaff = new Map<string, BrandStaffAssignmentDto[]>();
    for (const a of assignRows) {
      const list = assignByStaff.get(a.staffId) ?? [];
      list.push({
        branchId: a.branchId,
        roleId: a.staffRoleId,
        isPrimary: a.isPrimary,
        directRules: rulesByStaffBranch.get(`${a.staffId}:${a.branchId}`) ?? [],
      });
      assignByStaff.set(a.staffId, list);
    }

    return staffRows.map((s) => {
      const assignments = assignByStaff.get(s.id) ?? [];
      const isOwner =
        Boolean(s.roleId && ownerAndAdminRoleIds.ownerRoleIds.has(s.roleId)) ||
        assignments.some((a) => ownerAndAdminRoleIds.ownerRoleIds.has(a.roleId));
      const isBrandAdmin =
        !isOwner &&
        (Boolean(s.roleId && ownerAndAdminRoleIds.brandAdminRoleIds.has(s.roleId)) ||
          assignments.some((a) => ownerAndAdminRoleIds.brandAdminRoleIds.has(a.roleId)));

      return {
        id: s.id,
        staffCode: s.staffCode,
        hasPinConfigured: Boolean(s.pinHash),
        username: s.username,
        roleId: s.roleId,
        isOwner,
        isBrandAdmin,
        isSuspended: Boolean(s.suspendedAt),
        suspendedAt: s.suspendedAt ? new Date(s.suspendedAt).toISOString() : null,
        suspensionReason: s.suspensionReason ?? null,
        profile: {
          fullName: s.fullName,
          preferredName: s.preferredName,
          email: s.email,
          primaryPhone: s.primaryPhone,
          secondaryPhone: s.secondaryPhone,
          whatsappNumber: s.whatsappNumber,
          primaryAddress: s.primaryAddress,
          secondaryAddress: s.secondaryAddress,
          avatarUrl: s.avatarUrl,
          designation: s.designation,
        },
        idProofs: [
          {
            name: s.idProofName1,
            value: s.idProofValue1,
          },
          {
            name: s.idProofName2,
            value: s.idProofValue2,
          },
          {
            name: s.idProofName3,
            value: s.idProofValue3,
          },
          {
            name: s.idProofName4,
            value: s.idProofValue4,
          },
          {
            name: s.idProofName5,
            value: s.idProofValue5,
          },
        ],
        assignments,
      };
    });
  }
}
