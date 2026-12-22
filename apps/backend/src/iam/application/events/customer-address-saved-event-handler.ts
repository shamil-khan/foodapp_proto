import {
  CustomerAddressTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { CustomerAddressSavedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting CustomerAddressSaved onto CustomerAddressTable
export class CustomerAddressSavedEventHandler implements EventHandler<CustomerAddressSavedPayload> {
  public static readonly CONSUMER_NAME = 'CustomerAddressSavedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CustomerAddressSavedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const aCols = CustomerAddressTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CustomerAddressSavedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CustomerAddressSavedEventHandler.CONSUMER_NAME,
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

      if (p.isDefault) {
        await tx.execute(
          sqlUpdate(CustomerAddressTable)
            .set({
              isDefault: false,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(aCols.userId, p.userId)
            .whereNull(aCols.deletedAt)
            .compile(),
        );
      }

      const existing = await tx.queryOne(
        sqlSelect(CustomerAddressTable)
          .select([
            aCols.id,
          ])
          .whereEq(aCols.id, p.addressId)
          .whereEq(aCols.userId, p.userId)
          .activeOnly()
          .compile(),
      );

      if (existing) {
        await tx.execute(
          sqlUpdate(CustomerAddressTable)
            .set({
              label: p.label,
              recipientName: p.recipientName,
              city: p.city,
              county: p.county,
              postcodeSector: p.postcodeSector,
              streetAddress: p.streetAddress,
              isDefault: p.isDefault,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(aCols.id, p.addressId)
            .whereNull(aCols.deletedAt)
            .compile(),
        );
        return;
      }

      await tx.execute(
        sqlInsert(CustomerAddressTable)
          .values({
            id: p.addressId,
            userId: p.userId,
            label: p.label,
            recipientName: p.recipientName,
            city: p.city,
            county: p.county,
            postcodeSector: p.postcodeSector,
            streetAddress: p.streetAddress,
            isDefault: p.isDefault,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );
    });
  }
}
