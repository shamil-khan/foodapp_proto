import {
  LoyaltyLedgerTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PointsRevokedPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting PointsRevoked clawbacks onto LoyaltyLedgerTable
export class PointsRevokedEventHandler implements EventHandler<PointsRevokedPayload> {
  public static readonly CONSUMER_NAME = 'PointsRevokedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PointsRevokedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const lCols = LoyaltyLedgerTable.cols;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, PointsRevokedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PointsRevokedEventHandler.CONSUMER_NAME,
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
            status: 'REVOKED',
            auditReason: p.auditReason,
          })
          .withAuditBump(actorId)
          .whereEq(lCols.id, p.referenceEntryId)
          .whereNull(lCols.deletedAt)
          .compile(),
      );

      await tx.execute(
        sqlInsert(LoyaltyLedgerTable)
          .values({
            userId: p.userId,
            holderType: p.holderType,
            holderId: p.holderId,
            orderId: p.orderId,
            issuerScope: p.issuerScope,
            issuerBrandId: p.issuerBrandId,
            txType: 'REVOKED',
            sourceType: 'AUDIT_CLAWBACK',
            status: 'REVOKED',
            pointsDelta: -Math.abs(p.pointsRevoked),
            referenceEntryId: p.referenceEntryId,
            auditReason: p.auditReason,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
