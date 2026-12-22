import {
  DeviceProvisioningRequestTable,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { DeviceProvisioningRequestedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting DeviceProvisioningRequested onto DeviceProvisioningRequestTable
export class DeviceProvisioningRequestedEventHandler
  implements EventHandler<DeviceProvisioningRequestedPayload>
{
  public static readonly CONSUMER_NAME = 'DeviceProvisioningRequestedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<DeviceProvisioningRequestedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      DeviceProvisioningRequestedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: DeviceProvisioningRequestedEventHandler.CONSUMER_NAME,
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
        sqlInsert(DeviceProvisioningRequestTable)
          .values({
            id: p.requestId,
            brandId: p.brandId,
            branchId: p.branchId,
            requestedByStaffId: p.requestedByStaffId,
            quantity: p.quantity,
            terminalMode: p.terminalMode,
            hardwareNotes: p.hardwareNotes,
            shippingAddress: p.shippingAddress,
            status: 'REQUESTED',
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );
    });
  }
}
