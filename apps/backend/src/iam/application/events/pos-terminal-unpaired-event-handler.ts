import {
  PosTerminalDeviceTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PosTerminalUnpairedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler soft-deleting PosTerminalDeviceTable rows on PosTerminalUnpaired
export class PosTerminalUnpairedEventHandler implements EventHandler<PosTerminalUnpairedPayload> {
  public static readonly CONSUMER_NAME = 'PosTerminalUnpairedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PosTerminalUnpairedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const dCols = PosTerminalDeviceTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PosTerminalUnpairedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PosTerminalUnpairedEventHandler.CONSUMER_NAME,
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
            revokedAt: new Date(p.unpairedAt),
            revokedBy: p.unpairedByStaffId,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(dCols.id, p.deviceId)
          .whereNull(dCols.deletedAt)
          .compile(),
      );

      await tx.execute(sqlSoftDelete(PosTerminalDeviceTable, p.deviceId, event.metadata.actorId));
    });
  }
}
