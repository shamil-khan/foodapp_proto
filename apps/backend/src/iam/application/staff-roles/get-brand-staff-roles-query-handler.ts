import {
  StaffRolePermissionTable,
  StaffRoleTable,
  sqlSelect,
  type TenantPermission,
} from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface StaffRoleWithRightsDto {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly isSystemRole: boolean;
  readonly permissions: readonly TenantPermission[];
}

export interface GetBrandStaffRolesQuery extends Query<StaffRoleWithRightsDto[]> {
  readonly brandId: string;
}

// Lists predefined and custom roles alongside their assigned permission keys for a brand
export class GetBrandStaffRolesQueryHandler
  implements QueryHandler<GetBrandStaffRolesQuery, StaffRoleWithRightsDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: GetBrandStaffRolesQuery): Promise<StaffRoleWithRightsDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'staff:roles:manage');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const rCols = StaffRoleTable.cols;
    const rolesQuery = sqlSelect(StaffRoleTable)
      .select([
        rCols.id,
        rCols.brandId,
        rCols.name,
        rCols.description,
        rCols.isSystemRole,
      ])
      .whereEq(rCols.brandId, query.brandId)
      .activeOnly()
      .orderBy(rCols.name, 'ASC')
      .compile();

    const roles = await this.readRepo.findMany(rolesQuery);
    if (roles.length === 0) return [];

    // Load active permissions for all returned brand roles in one query
    const pCols = StaffRolePermissionTable.cols;
    const permsQuery = sqlSelect(StaffRolePermissionTable)
      .select([
        pCols.staffRoleId,
        pCols.permission,
      ])
      .whereIn(
        pCols.staffRoleId,
        roles.map((r) => r.id),
      )
      .activeOnly()
      .compile();

    const permRows = await this.readRepo.findMany(permsQuery);

    const permsByRole = new Map<string, TenantPermission[]>();
    for (const row of permRows) {
      const list = permsByRole.get(row.staffRoleId) ?? [];
      list.push(row.permission as TenantPermission);
      permsByRole.set(row.staffRoleId, list);
    }

    return roles.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      name: r.name,
      description: r.description,
      isSystemRole: r.isSystemRole,
      permissions: permsByRole.get(r.id) ?? [],
    }));
  }
}
