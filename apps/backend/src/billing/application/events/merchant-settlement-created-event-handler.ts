import {
  FinancialLedgerTable,
  MerchantSettlementTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  MerchantLoyaltyOffsetRequestedPayload,
  MerchantSettlementCreatedPayload,
} from '@/billing/domain/billing-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting MerchantSettlementCreated and requesting loyalty offset post-commit
export class MerchantSettlementCreatedEventHandler
  implements EventHandler<MerchantSettlementCreatedPayload>
{
  public static readonly CONSUMER_NAME = 'MerchantSettlementCreatedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<MerchantSettlementCreatedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const fCols = FinancialLedgerTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      MerchantSettlementCreatedEventHandler.CONSUMER_NAME,
    );

    const created = await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never duplicate MerchantSettlement rows or re-emit offset requests
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: MerchantSettlementCreatedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      await tx.execute(
        sqlInsert(MerchantSettlementTable)
          .values({
            id: p.settlementId,
            brandId: p.brandId,
            periodStart: new Date(p.periodStart),
            periodEnd: new Date(p.periodEnd),
            grossOnlinePayable: p.grossOnlinePayable,
            cashCommissionReceivable: p.cashCommissionReceivable,
            loyaltyFeeOffset: p.loyaltyFeeOffset,
            commissionVat: p.commissionVat,
            netPayout: p.netPayout,
            status: p.status,
            payoutReference: p.payoutReference ?? null,
            paidAt: p.paidAt ? new Date(p.paidAt) : null,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      // Bind all unsettled ledger lines for this brand to the created settlement
      await tx.execute(
        sqlUpdate(FinancialLedgerTable)
          .set({
            settlementId: p.settlementId,
          })
          .withAuditBump(actorId)
          .whereEq(fCols.brandId, p.brandId)
          .whereNull(fCols.settlementId)
          .whereNull(fCols.deletedAt)
          .compile(),
      );

      return true;
    });

    // Publish MerchantLoyaltyOffsetRequested strictly post-commit so Loyalty sees durable MerchantSettlement row
    if (created && p.requestLoyaltyOffset) {
      await this.eventBus.publish([
        {
          eventId: consumerScopedEventId(event.eventId, 'MerchantLoyaltyOffsetRequested'),
          aggregateId: p.settlementId,
          aggregateType: 'MerchantSettlement',
          eventType: 'MerchantLoyaltyOffsetRequested',
          version: 1,
          occurredAt: new Date(),
          payload: {
            settlementId: p.settlementId,
            brandId: p.brandId,
            maxOffset: p.cashCommissionReceivable,
            markPaidReference: p.payoutReference,
          } satisfies MerchantLoyaltyOffsetRequestedPayload,
          metadata: event.metadata,
        },
      ]);
    }
  }
}
