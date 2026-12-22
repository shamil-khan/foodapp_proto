import {
  LoyaltyLedgerTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PointsAuditStatusChangedPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsAuditStatusChanged onto LoyaltyLedgerTable
export class PointsAuditStatusChangedEventHandler
  implements EventHandler<PointsAuditStatusChangedPayload>
{
  public static readonly CONSUMER_NAME = 'PointsAuditStatusChangedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsAuditStatusChangedPayload>): Promise<void> {
    const p = event.payload;
    const lCols = LoyaltyLedgerTable.cols;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PointsAuditStatusChangedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsAuditStatusChangedEventHandler.CONSUMER_NAME,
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

      await tx.execute(
        sqlUpdate(LoyaltyLedgerTable)
          .set({
            status: p.nextStatus,
            auditReason: p.auditReason,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(lCols.id, p.entryId)
          .whereNull(lCols.deletedAt)
          .compile(),
      );
    });
  }
}
