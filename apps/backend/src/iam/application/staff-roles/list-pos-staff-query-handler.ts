import { BrandStaffTable, StaffBranchAssignmentTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandStaffAssignmentDto {
  readonly branchId: string;
  readonly roleId: string;
  readonly isPrimary: boolean;
}

export interface BrandStaffItemDto {
  readonly id: string;
  readonly name: string;
  readonly staffCode: string | null;
  readonly hasPinConfigured: boolean;
  readonly username: string | null;
  readonly email: string | null;
  readonly phoneNumber: string | null;
  readonly roleId: string | null;
  readonly assignments: readonly BrandStaffAssignmentDto[];
}

export interface ListPosStaffQuery extends Query<BrandStaffItemDto[]> {
  readonly brandId: string;
}

// Lists active staff members and their branch-role assignments for a brand
export class ListPosStaffQueryHandler
  implements QueryHandler<ListPosStaffQuery, BrandStaffItemDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListPosStaffQuery): Promise<BrandStaffItemDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'staff:manage');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const sCols = BrandStaffTable.cols;
    const sQ = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.name,
        sCols.staffCode,
        sCols.pinHash,
        sCols.username,
        sCols.email,
        sCols.phoneNumber,
        sCols.roleId,
      ])
      .whereEq(sCols.brandId, query.brandId)
      .activeOnly()
      .orderBy(sCols.name, 'ASC')
      .compile();
    const staffRows = await this.readRepo.findMany(sQ);
    if (staffRows.length === 0) return [];

    // Fetch active branch assignments for all returned brand staff in a single batch query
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
    const assignRows = await this.readRepo.findMany(aQ);
    const assignByStaff = new Map<string, BrandStaffAssignmentDto[]>();
    for (const a of assignRows) {
      const list = assignByStaff.get(a.staffId) ?? [];
      list.push({
        branchId: a.branchId,
        roleId: a.staffRoleId,
        isPrimary: a.isPrimary,
      });
      assignByStaff.set(a.staffId, list);
    }

    return staffRows.map((s) => ({
      id: s.id,
      name: s.name,
      staffCode: s.staffCode,
      hasPinConfigured: Boolean(s.pinHash),
      username: s.username,
      email: s.email,
      phoneNumber: s.phoneNumber,
      roleId: s.roleId,
      assignments: assignByStaff.get(s.id) ?? [],
    }));
  }
}
