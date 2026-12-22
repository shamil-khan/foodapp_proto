import { LoyaltyLedgerTable, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PointsHeldPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsHeld onto LoyaltyLedgerTable
export class PointsHeldEventHandler implements EventHandler<PointsHeldPayload> {
  public static readonly CONSUMER_NAME = 'PointsHeldEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsHeldPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, PointsHeldEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsHeldEventHandler.CONSUMER_NAME,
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
            txType: 'HELD',
            sourceType: 'ORDER_REDEEM_HOLD',
            status: 'HELD',
            pointsDelta: -Math.abs(p.pointsHeld),
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
