import type { OperationalStatus } from '@foodapp/db';
import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateBranchOperationalStatusResult {
  readonly operationalStatus: OperationalStatus;
  readonly statusLockedUntil: string | null;
}

export interface UpdateBranchOperationalStatusCommand
  extends Command<UpdateBranchOperationalStatusResult> {
  readonly branchId: string;
  readonly operationalStatus: OperationalStatus;
  readonly reason?: string;
}

// Rehydrate -> BranchAggregate -> BranchStatusUpdated -> DomainEventCommitter
export class UpdateBranchOperationalStatusCommandHandler
  implements
    CommandHandler<UpdateBranchOperationalStatusCommand, UpdateBranchOperationalStatusResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(
    cmd: UpdateBranchOperationalStatusCommand,
  ): Promise<Result<UpdateBranchOperationalStatusResult>> {
    const access = this.authz.assertBranchAccess(
      cmd.branchId,
      'brand:branch:update',
      'platform:support:branch-override',
    );
    if (!access.ok) return access;

    // Pure event-sourced rehydration from PgEventStore
    const aggregate = await this.rehydrator.rehydrate(cmd.branchId, BranchAggregate.empty);
    if (!aggregate) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const updateRes = aggregate.updateOperationalStatus(
      {
        operationalStatus: cmd.operationalStatus,
        reason: cmd.reason,
        bypassCooldown: this.authz.isPlatformAdmin(),
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: aggregate.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(aggregate);

    return ok({
      operationalStatus: aggregate.snapshot.operationalStatus,
      statusLockedUntil: aggregate.snapshot.statusLockedUntil,
    });
  }
}
