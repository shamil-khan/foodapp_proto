import {
  CustomerSavedSearchTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { CustomerSearchSavedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting CustomerSearchSaved and enforcing the 25-search retention cap
export class CustomerSearchSavedEventHandler implements EventHandler<CustomerSearchSavedPayload> {
  public static readonly CONSUMER_NAME = 'CustomerSearchSavedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CustomerSearchSavedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const sCols = CustomerSavedSearchTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CustomerSearchSavedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CustomerSearchSavedEventHandler.CONSUMER_NAME,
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

      const existing = await tx.queryOne(
        sqlSelect(CustomerSavedSearchTable)
          .select([
            sCols.id,
          ])
          .whereEq(sCols.userId, p.userId)
          .whereEq(sCols.searchType, p.searchType)
          .whereILike(sCols.queryText, p.queryText)
          .activeOnly()
          .compile(),
      );

      if (existing) {
        await tx.execute(
          sqlUpdate(CustomerSavedSearchTable)
            .set({
              city: p.city,
              county: p.county,
              postcodeSector: p.postcodeSector,
              tag: p.tag,
              lastUsedAt: new Date(),
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(sCols.id, existing.id)
            .whereNull(sCols.deletedAt)
            .compile(),
        );
      } else {
        await tx.execute(
          sqlInsert(CustomerSavedSearchTable)
            .values({
              userId: p.userId,
              searchType: p.searchType,
              queryText: p.queryText,
              city: p.city,
              county: p.county,
              postcodeSector: p.postcodeSector,
              tag: p.tag,
              lastUsedAt: new Date(),
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      }

      const recent = await tx.queryMany(
        sqlSelect(CustomerSavedSearchTable)
          .select([
            sCols.id,
          ])
          .whereEq(sCols.userId, p.userId)
          .activeOnly()
          .orderBy(sCols.lastUsedAt, 'DESC')
          .compile(),
      );
      for (const stale of recent.slice(25)) {
        await tx.execute(sqlSoftDelete(CustomerSavedSearchTable, stale.id, event.metadata.actorId));
      }
    });
  }
}
