import {
  DeviceProvisioningRequestTable,
  PosTerminalDeviceTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { DeviceProvisioningFulfilledPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting DeviceProvisioningFulfilled onto DeviceProvisioningRequest & PosTerminalDevice
export class DeviceProvisioningFulfilledEventHandler
  implements EventHandler<DeviceProvisioningFulfilledPayload>
{
  public static readonly CONSUMER_NAME = 'DeviceProvisioningFulfilledEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<DeviceProvisioningFulfilledPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const rCols = DeviceProvisioningRequestTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      DeviceProvisioningFulfilledEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: DeviceProvisioningFulfilledEventHandler.CONSUMER_NAME,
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

      for (const dev of p.devices) {
        await tx.execute(
          sqlInsert(PosTerminalDeviceTable)
            .values({
              id: dev.deviceId,
              brandId: p.brandId,
              branchId: p.branchId,
              deviceCode: dev.deviceCode,
              stationNumber: dev.stationNumber,
              label: dev.terminalLabel,
              terminalMode: dev.terminalMode,
              tokenHash: dev.tokenHash,
              status: 'PRE_PROVISIONED',
              pairedByStaffId: dev.pairedByStaffId,
              hardwareId: dev.hardwareId,
              hardwarePlatform: dev.hardwarePlatform,
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      }

      await tx.execute(
        sqlUpdate(DeviceProvisioningRequestTable)
          .set({
            status: 'PRE_PROVISIONED',
            fulfilledByPlatformUserId: p.fulfilledByPlatformUserId,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(rCols.id, p.requestId)
          .whereNull(rCols.deletedAt)
          .compile(),
      );
    });
  }
}
