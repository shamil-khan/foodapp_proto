import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface ReviewTakeawayWhitelistCommand extends Command {
  readonly branchId: string;
  readonly customerUserId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
}

// Rehydrate -> BranchAggregate -> TakeawayWhitelistReviewed -> DomainEventCommitter
export class ReviewTakeawayWhitelistCommandHandler
  implements CommandHandler<ReviewTakeawayWhitelistCommand>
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

  async execute(cmd: ReviewTakeawayWhitelistCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'branch:whitelist:manage');
    if (!access.ok) return access;

    const baseline = await this.lookup.loadBranchBaseline(cmd.branchId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.branchId,
      BranchAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const reviewRes = aggregate.reviewTakeawayWhitelist(cmd.customerUserId, cmd.decision, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!reviewRes.ok) return reviewRes;

    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
