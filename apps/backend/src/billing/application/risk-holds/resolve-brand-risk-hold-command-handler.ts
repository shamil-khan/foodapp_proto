import { BrandRiskHoldAggregate } from '@/billing/domain/brand-risk-hold-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface ResolveBrandRiskHoldCommand
  extends Command<{
    readonly holdId: string;
  }> {
  readonly holdId: string;
  readonly nextStatus: 'RESOLVED_CLEARED' | 'ESCALATED_DEACTIVATED';
  readonly resolutionOutcome: string;
}

// Pure event-sourced CommandHandler emitting BrandRiskHoldStatusUpdated via DomainEventCommitter
export class ResolveBrandRiskHoldCommandHandler
  implements
    CommandHandler<
      ResolveBrandRiskHoldCommand,
      {
        readonly holdId: string;
      }
    >
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: ResolveBrandRiskHoldCommand): Promise<
    Result<{
      readonly holdId: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:risk-hold:resolve');
    if (!perm.ok) return perm;

    const baseline = await this.lookup.findRiskHoldBaseline(cmd.holdId);
    if (!baseline) {
      return err(new DomainError('RISK_HOLD_NOT_FOUND', 'Risk hold case not found.', 404));
    }

    let agg = await this.rehydrator.rehydrate(baseline.id, BrandRiskHoldAggregate.empty);
    if (!agg) {
      agg = BrandRiskHoldAggregate.fromSnapshot(baseline.id, baseline);
    }

    const res = agg.resolveHold(
      {
        nextStatus: cmd.nextStatus,
        resolutionOutcome: cmd.resolutionOutcome,
        resolvedByUserId: this.request.actorId,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: baseline.brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok({
      holdId: baseline.id,
    });
  }
}
