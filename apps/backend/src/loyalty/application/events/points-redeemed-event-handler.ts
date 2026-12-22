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
import type { PointsRedeemedPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsRedeemed (checkout hold commit or B2B offset)
export class PointsRedeemedEventHandler implements EventHandler<PointsRedeemedPayload> {
  public static readonly CONSUMER_NAME = 'PointsRedeemedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsRedeemedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const lCols = LoyaltyLedgerTable.cols;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, PointsRedeemedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsRedeemedEventHandler.CONSUMER_NAME,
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

      // If redeeming held checkout points on an order, transition existing HELD rows to REDEEMED
      if (p.orderId) {
        const holds = await tx.queryMany(
          sqlSelect(LoyaltyLedgerTable)
            .select([
              lCols.id,
            ])
            .whereEq(lCols.orderId, p.orderId)
            .whereEq(lCols.holderId, p.holderId)
            .whereEq(lCols.status, 'HELD')
            .activeOnly()
            .compile(),
        );
        for (const hold of holds) {
          await tx.execute(
            sqlUpdate(LoyaltyLedgerTable)
              .set({
                status: 'REDEEMED',
              })
              .withAuditBump(actorId)
              .whereEq(lCols.id, hold.id)
              .whereNull(lCols.deletedAt)
              .compile(),
          );
        }
        return;
      }

      // Direct B2B merchant fee offset redemption appends a negative REDEEMED ledger entry
      await tx.execute(
        sqlInsert(LoyaltyLedgerTable)
          .values({
            userId: p.userId,
            holderType: p.holderType,
            holderId: p.holderId,
            orderId: null,
            issuerScope: p.issuerScope,
            issuerBrandId: p.issuerBrandId,
            txType: 'REDEEMED',
            sourceType: p.sourceType ?? 'B2B_SETTLEMENT_OFFSET',
            status: 'REDEEMED',
            pointsDelta: -Math.abs(p.pointsRedeemed),
            auditReason: p.auditReason ?? null,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
