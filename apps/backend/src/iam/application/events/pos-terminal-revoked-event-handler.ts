import {
  PosTerminalDeviceTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PosTerminalRevokedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting PosTerminalRevoked onto PosTerminalDeviceTable
export class PosTerminalRevokedEventHandler implements EventHandler<PosTerminalRevokedPayload> {
  public static readonly CONSUMER_NAME = 'PosTerminalRevokedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PosTerminalRevokedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const dCols = PosTerminalDeviceTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PosTerminalRevokedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PosTerminalRevokedEventHandler.CONSUMER_NAME,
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

      await tx.execute(
        sqlUpdate(PosTerminalDeviceTable)
          .set({
            status: 'REVOKED',
            revokedAt: new Date(p.revokedAt),
            revokedBy: p.revokedByStaffId,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(dCols.id, p.deviceId)
          .whereNull(dCols.deletedAt)
          .compile(),
      );
    });
  }
}
