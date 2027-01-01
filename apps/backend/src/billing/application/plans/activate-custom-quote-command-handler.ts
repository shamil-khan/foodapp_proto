import { BrandSubscriptionAggregate } from '@/billing/domain/brand-subscription-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface ActivateCustomQuoteCommand
  extends Command<{
    readonly subscriptionId: string;
  }> {
  readonly brandId: string;
  readonly monthlyBaseFee: string;
  readonly commissionRatePercent: string;
  readonly freeTurnoverShieldAmount: string;
  readonly commitmentMonths: number;
  readonly auditReason: string;
}

// Pure event-sourced CommandHandler emitting CustomQuoteActivated via DomainEventCommitter
export class ActivateCustomQuoteCommandHandler
  implements
    CommandHandler<
      ActivateCustomQuoteCommand,
      {
        readonly subscriptionId: string;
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

  async execute(cmd: ActivateCustomQuoteCommand): Promise<
    Result<{
      readonly subscriptionId: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:custom-quote:approve');
    if (!perm.ok) return perm;

    const baseline = await this.lookup.findBrandSubscriptionBaseline(cmd.brandId);
    if (!baseline) {
      return err(new DomainError('SUBSCRIPTION_NOT_FOUND', 'Brand subscription not found.', 404));
    }

    let agg = await this.rehydrator.rehydrate(baseline.id, BrandSubscriptionAggregate.empty);
    if (!agg) {
      agg = BrandSubscriptionAggregate.fromSnapshot(baseline.id, baseline);
    }

    const res = agg.activateCustomQuote(
      {
        monthlyBaseFee: cmd.monthlyBaseFee,
        commissionRatePercent: cmd.commissionRatePercent,
        freeTurnoverShieldAmount: cmd.freeTurnoverShieldAmount,
        commitmentMonths: cmd.commitmentMonths,
        auditReason: cmd.auditReason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok({
      subscriptionId: agg.snapshot.id,
    });
  }
}
