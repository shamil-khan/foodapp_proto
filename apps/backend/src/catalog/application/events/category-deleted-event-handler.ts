import {
  CategoryTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { CategoryDeletedPayload } from '@/catalog/domain/catalog-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler soft-deleting CategoryTable rows on CategoryDeleted
export class CategoryDeletedEventHandler implements EventHandler<CategoryDeletedPayload> {
  public static readonly CONSUMER_NAME = 'CategoryDeletedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CategoryDeletedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, CategoryDeletedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CategoryDeletedEventHandler.CONSUMER_NAME,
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

      await tx.execute(sqlSoftDelete(CategoryTable, p.categoryId, event.metadata.actorId));
    });
  }
}
