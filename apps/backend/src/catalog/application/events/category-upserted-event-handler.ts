import * as crypto from 'node:crypto';
import {
  CategoryTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { CategoryUpsertedPayload } from '@/catalog/domain/catalog-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting CategoryUpserted onto CategoryTable & notifying sync saga
export class CategoryUpsertedEventHandler implements EventHandler<CategoryUpsertedPayload> {
  public static readonly CONSUMER_NAME = 'CategoryUpsertedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus?: EventBus;

  constructor(uow: UnitOfWork, eventBus?: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<CategoryUpsertedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const cCols = CategoryTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CategoryUpsertedEventHandler.CONSUMER_NAME,
    );

    const applied = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CategoryUpsertedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      if (p.isNew) {
        await tx.execute(
          sqlInsert(CategoryTable)
            .values({
              id: p.categoryId,
              brandId: p.brandId,
              name: p.name,
              sortWeight: p.sortWeight,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
        return true;
      }

      await tx.execute(
        sqlUpdate(CategoryTable)
          .set({
            name: p.name,
            sortWeight: p.sortWeight,
          })
          .withAuditBump(actorId)
          .whereEq(cCols.id, p.categoryId)
          .whereNull(cCols.deletedAt)
          .compile(),
      );
      return true;
    });

    if (applied && this.eventBus) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'CategoryAggregate',
          eventType: 'BrandCatalogUpdated',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            categoryId: p.categoryId,
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
