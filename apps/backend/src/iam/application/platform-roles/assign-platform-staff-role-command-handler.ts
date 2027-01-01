import { PlatformStaffRoleTable, sqlSelect, UserTable } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { PlatformStaffAssignmentAggregate } from '@/iam/domain/platform-staff-assignment-aggregate';

export interface AssignPlatformStaffRoleCommand
  extends Command<{
    readonly userId: string;
    readonly platformStaffRoleId: string;
  }> {
  readonly userId: string;
  readonly platformStaffRoleId: string;
}

// Pure event-sourced CommandHandler committing PlatformStaffRoleAssigned to DomainEventStore
export class AssignPlatformStaffRoleCommandHandler
  implements
    CommandHandler<
      AssignPlatformStaffRoleCommand,
      {
        readonly userId: string;
        readonly platformStaffRoleId: string;
      }
    >
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    readRepo: ReadRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: AssignPlatformStaffRoleCommand): Promise<
    Result<{
      readonly userId: string;
      readonly platformStaffRoleId: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:staff:assign-role');
    if (!perm.ok) return perm;

    const rCols = PlatformStaffRoleTable.cols;
    const roleExists = await this.readRepo.exists(
      sqlSelect(PlatformStaffRoleTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.id, cmd.platformStaffRoleId)
        .activeOnly()
        .compile(),
    );
    if (!roleExists) {
      return err(new DomainError('PLATFORM_ROLE_NOT_FOUND', 'Platform role not found.', 404));
    }

    const uCols = UserTable.cols;
    const userRow = await this.readRepo.findOne(
      sqlSelect(UserTable)
        .select([
          uCols.id,
          uCols.role,
        ])
        .whereEq(uCols.id, cmd.userId)
        .activeOnly()
        .compile(),
    );
    if (userRow?.role !== 'PLATFORM_ADMIN') {
      return err(
        new DomainError('PLATFORM_STAFF_NOT_FOUND', 'Target platform staff user not found.', 404),
      );
    }

    const agg =
      (await this.rehydrator.rehydrate(cmd.userId, PlatformStaffAssignmentAggregate.empty)) ??
      PlatformStaffAssignmentAggregate.empty(cmd.userId);
    const res = agg.assignRole(cmd.platformStaffRoleId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
    });
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok({
      userId: cmd.userId,
      platformStaffRoleId: cmd.platformStaffRoleId,
    });
  }
}
