import { BrandSubscriptionAggregate } from '@/billing/domain/brand-subscription-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface IssueMandatoryNoticeCommand
  extends Command<{
    readonly noticeEffectiveAt: string;
  }> {
  readonly brandId: string;
  readonly noticeType: 'FEE_CHANGE' | 'DEACTIVATION';
  readonly reason: string;
}

// Pure event-sourced CommandHandler emitting MandatoryNoticeIssued via DomainEventCommitter
export class IssueMandatoryNoticeCommandHandler
  implements
    CommandHandler<
      IssueMandatoryNoticeCommand,
      {
        readonly noticeEffectiveAt: string;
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

  async execute(cmd: IssueMandatoryNoticeCommand): Promise<
    Result<{
      readonly noticeEffectiveAt: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:brand:notice-issue');
    if (!perm.ok) return perm;

    const baseline = await this.lookup.findBrandSubscriptionBaseline(cmd.brandId);
    if (!baseline) {
      return err(new DomainError('SUBSCRIPTION_NOT_FOUND', 'Brand subscription not found.', 404));
    }

    const noticePolicy = await this.lookup.findRegionalNoticeDays(baseline.countryCode);
    const statutoryDays =
      cmd.noticeType === 'FEE_CHANGE'
        ? noticePolicy.feeChangeNoticeDays
        : noticePolicy.deactivationNoticeDays;

    let agg = await this.rehydrator.rehydrate(baseline.id, BrandSubscriptionAggregate.empty);
    if (!agg) {
      agg = BrandSubscriptionAggregate.fromSnapshot(baseline.id, baseline);
    }

    const res = agg.issueMandatoryNotice(
      {
        noticeType: cmd.noticeType,
        statutoryNoticeDays: statutoryDays,
        reason: cmd.reason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!res.ok) return res;

    const effectiveAt = agg.snapshot.noticeEffectiveAt ?? new Date().toISOString();
    await this.committer.commit(agg);
    return ok({
      noticeEffectiveAt: effectiveAt,
    });
  }
}
