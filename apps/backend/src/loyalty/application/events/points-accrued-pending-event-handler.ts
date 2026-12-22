import { LoyaltyLedgerTable, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PointsAccruedPendingPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsAccruedPending onto LoyaltyLedgerTable
export class PointsAccruedPendingEventHandler implements EventHandler<PointsAccruedPendingPayload> {
  public static readonly CONSUMER_NAME = 'PointsAccruedPendingEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsAccruedPendingPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PointsAccruedPendingEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsAccruedPendingEventHandler.CONSUMER_NAME,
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
        sqlInsert(LoyaltyLedgerTable)
          .values({
            userId: p.userId,
            holderType: p.holderType,
            holderId: p.holderId,
            orderId: p.orderId,
            issuerScope: p.issuerScope,
            issuerBrandId: p.issuerBrandId,
            txType: 'EARNED',
            sourceType: p.sourceType,
            status: 'PENDING_MATURATION',
            pointsDelta: p.pointsEarned,
            maturesAt: new Date(p.maturesAt),
            expiresAt: new Date(p.expiresAt),
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
