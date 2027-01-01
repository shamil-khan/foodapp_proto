import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeactivateBranchCommand
  extends Command<{
    readonly branchId: string;
  }> {
  readonly brandId: string;
  readonly branchId: string;
  readonly auditReason: string;
}

// Permanently deactivates a branch after verifying zero unsettled active orders remain
export class DeactivateBranchCommandHandler
  implements
    CommandHandler<
      DeactivateBranchCommand,
      {
        readonly branchId: string;
      }
    >
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: DeactivateBranchCommand): Promise<
    Result<{
      readonly branchId: string;
    }>
  > {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'brand:branch:deactivate');
    if (!access.ok) return access;

    // Pure event-sourced rehydration from PgEventStore (zero SQL baseline fallback)
    const agg = await this.rehydrator.rehydrate(cmd.branchId, BranchAggregate.empty);
    if (!agg || agg.snapshot.brandId !== cmd.brandId) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const hasUnsettledOrders = await this.lookup.hasUnsettledOrdersForBranch(cmd.branchId);
    const deactivateResult = agg.deactivate(
      {
        hasUnsettledOrders,
        auditReason: cmd.auditReason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!deactivateResult.ok) return deactivateResult;

    await this.committer.commit(agg);
    return ok({
      branchId: cmd.branchId,
    });
  }
}
