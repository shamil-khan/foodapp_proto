import {
  LoyaltyLedgerTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PointsReleasedPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsReleased onto LoyaltyLedgerTable
export class PointsReleasedEventHandler implements EventHandler<PointsReleasedPayload> {
  public static readonly CONSUMER_NAME = 'PointsReleasedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsReleasedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const lCols = LoyaltyLedgerTable.cols;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, PointsReleasedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsReleasedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            prCols.eventId,
          ])
          .returning([
            prCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      const holds = await tx.queryMany(
        sqlSelect(LoyaltyLedgerTable)
          .select([
            lCols.id,
            lCols.userId,
            lCols.pointsDelta,
            lCols.issuerScope,
            lCols.issuerBrandId,
          ])
          .whereEq(lCols.orderId, p.orderId)
          .whereEq(lCols.holderId, p.holderId)
          .whereEq(lCols.status, 'HELD')
          .activeOnly()
          .compile(),
      );

      for (const row of holds) {
        await tx.execute(
          sqlUpdate(LoyaltyLedgerTable)
            .set({
              status: 'RELEASED',
              auditReason: p.reason,
            })
            .withAuditBump(actorId)
            .whereEq(lCols.id, row.id)
            .whereNull(lCols.deletedAt)
            .compile(),
        );

        await tx.execute(
          sqlInsert(LoyaltyLedgerTable)
            .values({
              userId: p.userId ?? row.userId,
              holderType: 'CUSTOMER',
              holderId: p.holderId,
              orderId: p.orderId,
              issuerScope: row.issuerScope,
              issuerBrandId: row.issuerBrandId,
              txType: 'RELEASED',
              sourceType: 'ORDER_HOLD_RELEASE',
              status: 'RELEASED',
              pointsDelta: Math.abs(row.pointsDelta),
              referenceEntryId: row.id,
              auditReason: p.reason,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
      }
    });
  }
}
