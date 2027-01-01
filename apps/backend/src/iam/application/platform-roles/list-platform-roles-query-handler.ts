import { PlatformStaffRolePermissionTable, PlatformStaffRoleTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { PlatformPermission } from '@/core/domain/shared-types';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface PlatformRoleSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly isSystemRole: boolean;
  readonly permissions: PlatformPermission[];
}

export interface ListPlatformRolesQuery extends Query<PlatformRoleSummaryDto[]> {}

// Lists all active system and custom platform staff roles with their permission keys via ReadRepository
export class ListPlatformRolesQueryHandler
  implements QueryHandler<ListPlatformRolesQuery, PlatformRoleSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(): Promise<PlatformRoleSummaryDto[]> {
    const perm = this.authz.assertPermission('platform:role:read');
    if (!perm.ok) {
      throw new DomainError(perm.error.code, perm.error.message, 403);
    }

    const rCols = PlatformStaffRoleTable.cols;
    const roles = await this.readRepo.findMany(
      sqlSelect(PlatformStaffRoleTable).activeOnly().orderBy(rCols.name, 'ASC').compile(),
    );
    if (roles.length === 0) return [];

    const rpCols = PlatformStaffRolePermissionTable.cols;
    const permRows = await this.readRepo.findMany(
      sqlSelect(PlatformStaffRolePermissionTable)
        .select([
          rpCols.platformStaffRoleId,
          rpCols.permission,
        ])
        .whereIn(
          rpCols.platformStaffRoleId,
          roles.map((r) => r.id),
        )
        .activeOnly()
        .compile(),
    );

    const byRole = new Map<string, PlatformPermission[]>();
    for (const row of permRows) {
      const list = byRole.get(row.platformStaffRoleId) ?? [];
      list.push(row.permission as PlatformPermission);
      byRole.set(row.platformStaffRoleId, list);
    }

    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystemRole: r.isSystemRole,
      permissions: byRole.get(r.id) ?? [],
    }));
  }
}
