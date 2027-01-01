import { BrandPaymentCardAggregate } from '@/billing/domain/brand-payment-card-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteBrandPaymentCardCommand extends Command {
  readonly brandId?: string;
  readonly cardId: string;
}

// Pure event-sourced CommandHandler emitting BrandPaymentCardDeleted via DomainEventCommitter
export class DeleteBrandPaymentCardCommandHandler
  implements CommandHandler<DeleteBrandPaymentCardCommand>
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

  async execute(cmd: DeleteBrandPaymentCardCommand): Promise<Result<void>> {
    const brandId = cmd.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'ledger:saved-card:manage');
    if (!access.ok) return access;

    const baseline = await this.lookup.findBrandCardBaseline(brandId, cmd.cardId);
    if (!baseline) {
      return err(new DomainError('CARD_NOT_FOUND', 'Saved payment card not found.', 404));
    }

    let agg = await this.rehydrator.rehydrate(cmd.cardId, BrandPaymentCardAggregate.empty);
    if (!agg) {
      agg = BrandPaymentCardAggregate.fromSnapshot(cmd.cardId, baseline);
    }

    const res = agg.removeCard({
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId,
    });
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok(undefined);
  }
}
