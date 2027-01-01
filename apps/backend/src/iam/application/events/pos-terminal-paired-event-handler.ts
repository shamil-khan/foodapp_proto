import {
  PosTerminalDeviceTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PosTerminalPairedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting PosTerminalPaired onto PosTerminalDeviceTable
export class PosTerminalPairedEventHandler implements EventHandler<PosTerminalPairedPayload> {
  public static readonly CONSUMER_NAME = 'PosTerminalPairedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PosTerminalPairedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const dCols = PosTerminalDeviceTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PosTerminalPairedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PosTerminalPairedEventHandler.CONSUMER_NAME,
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

      if (p.isRebind) {
        await tx.execute(
          sqlUpdate(PosTerminalDeviceTable)
            .set({
              stationNumber: p.stationNumber,
              label: p.terminalLabel,
              terminalMode: p.terminalMode,
              tokenHash: p.tokenHash,
              status: 'ACTIVE',
              pairedByStaffId: p.pairedByStaffId,
              hardwareId: p.hardwareId,
              hardwarePlatform: p.hardwarePlatform,
              deviceModel: p.deviceModel,
              pairedIpAddress: p.pairedIpAddress,
              assetTag: p.assetTag,
              lastSeenAt: new Date(),
              revokedAt: null,
              revokedBy: null,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(dCols.id, p.deviceId)
            .whereNull(dCols.deletedAt)
            .compile(),
        );
        return;
      }

      await tx.execute(
        sqlInsert(PosTerminalDeviceTable)
          .values({
            id: p.deviceId,
            brandId: p.brandId,
            branchId: p.branchId,
            deviceCode: p.deviceCode,
            stationNumber: p.stationNumber,
            label: p.terminalLabel,
            terminalMode: p.terminalMode,
            tokenHash: p.tokenHash,
            status: 'ACTIVE',
            pairedByStaffId: p.pairedByStaffId,
            hardwareId: p.hardwareId,
            hardwarePlatform: p.hardwarePlatform,
            deviceModel: p.deviceModel,
            pairedIpAddress: p.pairedIpAddress,
            assetTag: p.assetTag,
            lastSeenAt: new Date(),
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );
    });
  }
}
