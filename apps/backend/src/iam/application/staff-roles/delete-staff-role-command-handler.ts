import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { StaffRoleAggregate } from '@/iam/domain/staff-role-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface DeleteStaffRoleCommand extends Command {
  readonly roleId: string;
}

// Rehydrate -> StaffRoleAggregate.softDelete -> StaffRoleDeleted -> DomainEventCommitter
export class DeleteStaffRoleCommandHandler implements CommandHandler<DeleteStaffRoleCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: DeleteStaffRoleCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected roles and replay PgEventStore events
    const baseline = await this.lookup.loadStaffRoleBaseline(cmd.roleId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.roleId,
      StaffRoleAggregate.empty,
      baseline,
    );
    if (!aggregate || aggregate.snapshot.isDeleted) {
      return err(new DomainError('ROLE_NOT_FOUND', `Role ${cmd.roleId} not found.`, 404));
    }

    const access = this.authz.assertBrandAccess(aggregate.snapshot.brandId, 'staff:roles:manage');
    if (!access.ok) return access;

    const inUse = await this.lookup.hasActiveRoleAssignments(aggregate.id);
    const delRes = aggregate.softDelete(inUse, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!delRes.ok) return delRes;

    // Commit StaffRoleDeleted event & notify StaffRoleDeletedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
