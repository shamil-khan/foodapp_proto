import { sqlSelect, UserTable } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface PlatformStaffUserDto {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly platformStaffRoleId: string | null;
  readonly banned: boolean;
}

export interface ListPlatformStaffQuery extends Query<readonly PlatformStaffUserDto[]> {}

// Lists all internal PLATFORM_ADMIN users for role assignment in Platform Admin RBAC console
export class ListPlatformStaffQueryHandler
  implements QueryHandler<ListPlatformStaffQuery, readonly PlatformStaffUserDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(): Promise<readonly PlatformStaffUserDto[]> {
    const perm = this.authz.assertPermission('platform:role:read');
    if (!perm.ok) throw new DomainError(perm.error.code, perm.error.message, 403);

    const uCols = UserTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(UserTable)
        .select([
          uCols.id,
          uCols.email,
          uCols.name,
          uCols.platformStaffRoleId,
          uCols.banned,
        ])
        .whereEq(uCols.role, 'PLATFORM_ADMIN')
        .activeOnly()
        .orderBy(uCols.name, 'ASC')
        .compile(),
    );

    return rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      platformStaffRoleId: u.platformStaffRoleId,
      banned: Boolean(u.banned),
    }));
  }
}

export type { PlatformStaffUserDto as InternalPlatformStaffDto };
