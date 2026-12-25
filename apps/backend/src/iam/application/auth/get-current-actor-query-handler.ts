import { BrandStaffTable, sqlSelect, UserTable } from '@foodapp/db';
import { env } from '@/config/env';
import type { RequestContext } from '@/container';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { resolveStaffActorEmail } from '@/iam/domain/auth-actor';

export interface ActiveActorProfileDto {
  readonly id: string;
  readonly source: 'ANONYMOUS' | 'CUSTOMER' | 'POS_STAFF' | 'PLATFORM_STAFF';
  readonly name: string;
  readonly fullName?: string;
  readonly preferredName?: string | null;
  readonly email: string;
  readonly roleName: string;
  readonly brandId?: string;
  readonly branchId?: string;
}

export interface GetCurrentActorQuery extends Query<ActiveActorProfileDto | null> {}

// Resolves the authenticated actor's profile (POS staff or global customer/platform user)
export class GetCurrentActorQueryHandler
  implements QueryHandler<GetCurrentActorQuery, ActiveActorProfileDto | null>
{
  private readonly readRepo: ReadRepository;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, request: RequestContext) {
    this.readRepo = readRepo;
    this.request = request;
  }

  async execute(): Promise<ActiveActorProfileDto | null> {
    if (this.request.actorSource === 'POS_STAFF') {
      const { cols } = BrandStaffTable;
      const q = sqlSelect(BrandStaffTable)
        .select([
          cols.id,
          cols.fullName,
          cols.preferredName,
          cols.username,
          cols.email,
          cols.brandId,
        ])
        .whereEq(cols.id, this.request.actorId)
        .whereNull(cols.suspendedAt)
        .activeOnly()
        .compile();

      const staff = await this.readRepo.findOne(q);
      if (!staff) return null;

      const fallbackEmail = resolveStaffActorEmail({
        explicitEmail: staff.email,
        username: staff.username,
        staffId: staff.id,
        syntheticEmailDomain: env.syntheticEmailDomain,
      });

      return {
        id: staff.id,
        source: 'POS_STAFF',
        name: staff.preferredName ?? staff.fullName,
        fullName: staff.fullName,
        preferredName: staff.preferredName,
        email: fallbackEmail,
        roleName: this.request.roleName ?? '',
        brandId: staff.brandId,
        branchId: this.request.branchId,
      };
    }

    if (this.request.actorSource === 'CUSTOMER' || this.request.actorSource === 'PLATFORM_STAFF') {
      const { cols } = UserTable;
      const q = sqlSelect(UserTable)
        .select([
          cols.id,
          cols.name,
          cols.email,
          cols.role,
        ])
        .whereEq(cols.id, this.request.actorId)
        .activeOnly()
        .compile();

      const user = await this.readRepo.findOne(q);
      if (!user) return null;

      return {
        id: user.id,
        source: this.request.actorSource,
        name: user.name,
        email: user.email,
        roleName: user.role,
      };
    }

    return null;
  }
}
