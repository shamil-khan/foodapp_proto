import {
  CustomerAddressTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { CustomerAddressDeletedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler soft-deleting CustomerAddressTable rows on CustomerAddressDeleted
export class CustomerAddressDeletedEventHandler
  implements EventHandler<CustomerAddressDeletedPayload>
{
  public static readonly CONSUMER_NAME = 'CustomerAddressDeletedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CustomerAddressDeletedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CustomerAddressDeletedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CustomerAddressDeletedEventHandler.CONSUMER_NAME,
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

      await tx.execute(sqlSoftDelete(CustomerAddressTable, p.addressId, event.metadata.actorId));
    });
  }
}
