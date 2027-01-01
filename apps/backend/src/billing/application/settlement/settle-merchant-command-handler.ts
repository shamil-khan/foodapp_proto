import {
  FinancialLedgerAggregate,
  type MerchantSettlementCreatedDto,
} from '@/billing/domain/financial-ledger-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export type SettleMerchantResultDto = MerchantSettlementCreatedDto;

export interface SettleMerchantCommand extends Command<SettleMerchantResultDto> {
  readonly brandId: string;
  readonly applyLoyaltyOffset?: boolean;
  readonly markPaidReference?: string;
}

// Nets unsettled online payables against cash/COD commission receivables via FinancialLedgerAggregate
export class SettleMerchantCommandHandler
  implements CommandHandler<SettleMerchantCommand, SettleMerchantResultDto>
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

  async execute(cmd: SettleMerchantCommand): Promise<Result<SettleMerchantResultDto>> {
    const access = this.authz.assertBrandAccess(
      cmd.brandId,
      'ledger:entry:read',
      'platform:support:billing-settle',
    );
    if (!access.ok) return access;

    const brand = await this.lookup.findBrandForSettlement(cmd.brandId);
    if (!brand) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Merchant not found.', 404));
    }
    if (!brand.isActiveOverride) {
      return err(
        new DomainError(
          'MERCHANT_FROZEN',
          'Payout blocked: merchant account is suspended/frozen.',
          403,
        ),
      );
    }

    // Rehydrate purely from PgEventStore when stream exists; only load v0 SQL baseline on first event
    let ledger = await this.rehydrator.rehydrate(cmd.brandId, FinancialLedgerAggregate.empty);
    if (!ledger) {
      const baseline = await this.lookup.loadLedgerBaseline(cmd.brandId);
      ledger = FinancialLedgerAggregate.fromSnapshot(cmd.brandId, baseline);
    }

    const created = ledger.createSettlement(
      {
        applyLoyaltyOffset: cmd.applyLoyaltyOffset,
        markPaidReference: cmd.markPaidReference,
        isPayoutHeld: brand.isPayoutHeld,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!created.ok) return created;

    try {
      await this.committer.commit(ledger);
    } catch (error) {
      if (error instanceof DomainError) return err(error);
      throw error;
    }
    return ok(created.value);
  }
}
