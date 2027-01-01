import * as crypto from 'node:crypto';
import { RegionalBillingPolicyAggregate } from '@/billing/domain/regional-billing-policy-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';

export interface UpsertRegionalDiscountPolicyCommand
  extends Command<{
    readonly discountPolicyId: string;
  }> {
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly name: string;
  readonly halfYearlyDiscountPercent: string;
  readonly yearlyDiscountPercent: string;
  readonly launchPromoPercent: string;
  readonly launchPromoMonths: number;
  readonly referralBonusPercent?: string;
}

// Pure event-sourced CommandHandler committing RegionalDiscountPolicyUpserted to DomainEventStore
export class UpsertRegionalDiscountPolicyCommandHandler
  implements
    CommandHandler<
      UpsertRegionalDiscountPolicyCommand,
      {
        readonly discountPolicyId: string;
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

  async execute(cmd: UpsertRegionalDiscountPolicyCommand): Promise<
    Result<{
      readonly discountPolicyId: string;
    }>
  > {
    const cleanCountry = cmd.countryCode.trim().toUpperCase();
    const existing = await this.lookup.findActiveDiscountPolicy(cleanCountry);
    const perm = this.authz.assertPermission(
      existing ? 'platform:billing-discount:update' : 'platform:billing-discount:create',
    );
    if (!perm.ok) return perm;

    const discountPolicyId = existing?.id ?? crypto.randomUUID();
    const agg =
      (await this.rehydrator.rehydrate(discountPolicyId, RegionalBillingPolicyAggregate.empty)) ??
      RegionalBillingPolicyAggregate.empty(discountPolicyId);
    const aggRes = agg.recordDiscountUpsert(
      {
        isNew: !existing,
        countryCode: cleanCountry,
        currencyCode: cmd.currencyCode,
        name: cmd.name,
        halfYearlyDiscountPercent: cmd.halfYearlyDiscountPercent,
        yearlyDiscountPercent: cmd.yearlyDiscountPercent,
        launchPromoPercent: cmd.launchPromoPercent,
        launchPromoMonths: cmd.launchPromoMonths,
        referralBonusPercent: cmd.referralBonusPercent,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(agg);
    return ok({
      discountPolicyId,
    });
  }
}
