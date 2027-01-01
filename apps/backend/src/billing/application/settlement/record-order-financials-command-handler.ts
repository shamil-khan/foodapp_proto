import Decimal from 'decimal.js';
import type { PaymentChannelMode } from '@/billing/domain/billing-events';
import { FinancialLedgerAggregate } from '@/billing/domain/financial-ledger-aggregate';
import { StandardVatStrategy } from '@/billing/domain/vat-strategy';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { roundMoney } from '@/core/domain/money';
import { ok, type Result } from '@/core/domain/result';

export interface RecordOrderFinancialsCommand extends Command<void> {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly customerId?: string;
  readonly paymentMethod: PaymentChannelMode;
  readonly gatewayReference?: string;
  readonly subtotal: Decimal;
  readonly vat: Decimal;
  readonly deliveryFee: Decimal;
  readonly loyaltyDiscount: Decimal;
  readonly allowLoyaltyEarn: boolean;
  readonly actorId: string;
  readonly requestId?: string;
}

// Rehydrates FinancialLedgerAggregate, records double-entry order settlement, and commits via DomainEventCommitter
export class RecordOrderFinancialsCommandHandler
  implements CommandHandler<RecordOrderFinancialsCommand, void>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly vatStrategy = new StandardVatStrategy();

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
  }

  async execute(cmd: RecordOrderFinancialsCommand): Promise<Result<void>> {
    const terms = await this.lookup.getBrandSubscriptionTerms(cmd.brandId);
    const shieldRemaining = Decimal.max(
      new Decimal(0),
      terms.freeTurnoverShieldAmount.minus(terms.settledTurnoverUsed),
    );
    const commissionableSubtotal = roundMoney(
      Decimal.max(new Decimal(0), cmd.subtotal.minus(shieldRemaining)),
    );
    const commissionNet = roundMoney(
      commissionableSubtotal.mul(terms.commissionRatePercent).div(100),
    );
    const commissionVat = this.vatStrategy.calculateCommissionVat(commissionNet);

    // Rehydrate purely from PgEventStore when stream exists; only load v0 SQL baseline on first event
    let ledger = await this.rehydrator.rehydrate(cmd.brandId, FinancialLedgerAggregate.empty);
    if (!ledger) {
      const baseline = await this.lookup.loadLedgerBaseline(cmd.brandId);
      ledger = FinancialLedgerAggregate.fromSnapshot(cmd.brandId, baseline);
    }

    const rec = ledger.recordOrderSettlement(
      {
        orderId: cmd.orderId,
        branchId: cmd.branchId,
        brandId: cmd.brandId,
        customerId: cmd.customerId,
        paymentMethod: cmd.paymentMethod,
        gatewayReference: cmd.gatewayReference,
        subtotal: cmd.subtotal,
        vat: cmd.vat,
        deliveryFee: cmd.deliveryFee,
        loyaltyDiscount: cmd.loyaltyDiscount,
        commissionRatePercent: terms.commissionRatePercent,
        freeTurnoverShieldAmount: terms.freeTurnoverShieldAmount,
        settledTurnoverUsed: terms.settledTurnoverUsed,
        commissionVat,
        allowLoyaltyEarn: cmd.allowLoyaltyEarn,
      },
      {
        requestId: cmd.requestId,
        actorId: cmd.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!rec.ok) return rec;

    await this.committer.commit(ledger);
    return ok(undefined);
  }
}
