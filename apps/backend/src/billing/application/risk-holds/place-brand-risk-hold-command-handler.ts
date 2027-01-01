import * as crypto from 'node:crypto';
import { BrandRiskHoldAggregate } from '@/billing/domain/brand-risk-hold-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { RiskHoldCategory, RiskHoldScope, RiskHoldSeverity } from '@/core/domain/shared-types';

export interface PlaceBrandRiskHoldCommand
  extends Command<{
    readonly holdId: string;
    readonly caseReference: string;
  }> {
  readonly brandId: string;
  readonly caseCategory: RiskHoldCategory;
  readonly severity: RiskHoldSeverity;
  readonly holdScope: RiskHoldScope;
  readonly title: string;
  readonly merchantVisibleReason: string;
  readonly internalInvestigationNotes?: string | null;
}

// Pure event-sourced CommandHandler emitting BrandRiskHoldPlaced via DomainEventCommitter
export class PlaceBrandRiskHoldCommandHandler
  implements
    CommandHandler<
      PlaceBrandRiskHoldCommand,
      {
        readonly holdId: string;
        readonly caseReference: string;
      }
    >
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: PlaceBrandRiskHoldCommand): Promise<
    Result<{
      readonly holdId: string;
      readonly caseReference: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:risk-hold:place');
    if (!perm.ok) return perm;

    const brand = await this.lookup.findBrandForSettlement(cmd.brandId);
    if (!brand) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }

    const noticePolicy = await this.lookup.findRegionalNoticeDays(brand.countryCode);
    const holdId = crypto.randomUUID();
    const aggRes = BrandRiskHoldAggregate.placeHold(
      holdId,
      {
        brandId: cmd.brandId,
        caseCategory: cmd.caseCategory,
        severity: cmd.severity,
        holdScope: cmd.holdScope,
        title: cmd.title,
        merchantVisibleReason: cmd.merchantVisibleReason,
        internalInvestigationNotes: cmd.internalInvestigationNotes,
        heldAmountAtStart: brand.unsettledPayable,
        currencyCode: brand.currencyCode,
        payoutHoldMaxDays: noticePolicy.payoutHoldMaxDays,
        placedByUserId: this.request.actorId,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    const snap = aggRes.value.snapshot;
    return ok({
      holdId: snap.id,
      caseReference: snap.caseReference,
    });
  }
}
