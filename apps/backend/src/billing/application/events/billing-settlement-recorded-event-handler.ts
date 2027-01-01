import {
  BrandSubscriptionTable,
  FinancialLedgerTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BillingSettlementRecordedPayload } from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { formatMoney, money } from '@/core/domain/money';

// Idempotent read-model EventHandler projecting BillingSettlementRecorded onto FinancialLedgerTable
export class BillingSettlementRecordedEventHandler
  implements EventHandler<BillingSettlementRecordedPayload>
{
  public static readonly CONSUMER_NAME = 'BillingSettlementRecordedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BillingSettlementRecordedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BillingSettlementRecordedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never append duplicate journal lines
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BillingSettlementRecordedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      if (Number.parseFloat(p.shieldConsumedDelta) > 0) {
        const sCols = BrandSubscriptionTable.cols;
        const sub = await tx.queryOne(
          sqlSelect(BrandSubscriptionTable)
            .select([
              sCols.id,
              sCols.settledTurnoverUsed,
            ])
            .whereEq(sCols.brandId, p.brandId)
            .activeOnly()
            .compile(),
        );
        if (sub) {
          const nextUsed = formatMoney(
            money(sub.settledTurnoverUsed).plus(money(p.shieldConsumedDelta)),
          );
          await tx.execute(
            sqlUpdate(BrandSubscriptionTable)
              .set({
                settledTurnoverUsed: nextUsed,
              })
              .withAuditBump(actorId)
              .whereEq(sCols.id, sub.id)
              .compile(),
          );
        }
      }

      for (const line of p.journalLines) {
        await tx.execute(
          sqlInsert(FinancialLedgerTable)
            .values({
              orderId: p.orderId,
              brandId: p.brandId,
              entityName: `${line.accountCode}:${p.branchId}`,
              accountCode: line.accountCode,
              debitAmount: line.side === 'DEBIT' ? line.amount : '0.00',
              creditAmount: line.side === 'CREDIT' ? line.amount : '0.00',
              description: line.description,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
      }
    });
  }
}
