import * as crypto from 'node:crypto';
import {
  CatalogItemTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { CatalogItemUpsertedPayload } from '@/catalog/domain/catalog-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting CatalogItemUpserted onto CatalogItemTable & notifying sync saga
export class CatalogItemUpsertedEventHandler implements EventHandler<CatalogItemUpsertedPayload> {
  public static readonly CONSUMER_NAME = 'CatalogItemUpsertedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus?: EventBus;

  constructor(uow: UnitOfWork, eventBus?: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<CatalogItemUpsertedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const mCols = CatalogItemTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CatalogItemUpsertedEventHandler.CONSUMER_NAME,
    );

    const applied = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CatalogItemUpsertedEventHandler.CONSUMER_NAME,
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
          sqlInsert(CatalogItemTable)
            .values({
              id: p.catalogItemId,
              categoryId: p.categoryId,
              branchId: p.branchId,
              name: p.name,
              description: p.description,
              basePrice: p.basePrice.toFixed(2),
              vatRate: p.vatRate.toFixed(2),
              imageUrl: p.imageUrl,
              allergenFlags: Array.from(p.allergenFlags),
              ingredientTags: Array.from(p.ingredientTags),
              kdsTarget: p.kdsTarget,
              isActive: p.isActive,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
        return true;
      }

      await tx.execute(
        sqlUpdate(CatalogItemTable)
          .set({
            categoryId: p.categoryId,
            name: p.name,
            description: p.description,
            basePrice: p.basePrice.toFixed(2),
            vatRate: p.vatRate.toFixed(2),
            imageUrl: p.imageUrl,
            allergenFlags: Array.from(p.allergenFlags),
            ingredientTags: Array.from(p.ingredientTags),
            kdsTarget: p.kdsTarget,
            isActive: p.isActive,
          })
          .withAuditBump(actorId)
          .whereEq(mCols.id, p.catalogItemId)
          .whereNull(mCols.deletedAt)
          .compile(),
      );
      return true;
    });

    if (applied && this.eventBus) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'CatalogItemAggregate',
          eventType: 'BrandCatalogUpdated',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            catalogItemId: p.catalogItemId,
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
