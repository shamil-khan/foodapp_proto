import * as crypto from 'node:crypto';
import {
  ItemModifierTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { ItemModifiersReplacedPayload } from '@/catalog/domain/catalog-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler syncing ItemModifierTable rows on ItemModifiersReplaced
export class ItemModifiersReplacedEventHandler
  implements EventHandler<ItemModifiersReplacedPayload>
{
  public static readonly CONSUMER_NAME = 'ItemModifiersReplacedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus?: EventBus;

  constructor(uow: UnitOfWork, eventBus?: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<ItemModifiersReplacedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const modCols = ItemModifierTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      ItemModifiersReplacedEventHandler.CONSUMER_NAME,
    );

    const applied = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: ItemModifiersReplacedEventHandler.CONSUMER_NAME,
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

      const existing = await tx.queryMany(
        sqlSelect(ItemModifierTable)
          .select([
            modCols.id,
          ])
          .whereEq(modCols.catalogItemId, p.catalogItemId)
          .activeOnly()
          .compile(),
      );
      const existingIds = new Set(existing.map((e) => e.id));
      const keptIds = new Set<string>();

      for (const entry of p.modifiers) {
        if (entry.id && existingIds.has(entry.id)) {
          keptIds.add(entry.id);
          await tx.execute(
            sqlUpdate(ItemModifierTable)
              .set({
                name: entry.name,
                extraPrice: entry.extraPrice.toFixed(2),
              })
              .withAuditBump(actorId)
              .whereEq(modCols.id, entry.id)
              .whereNull(modCols.deletedAt)
              .compile(),
          );
        } else {
          await tx.execute(
            sqlInsert(ItemModifierTable)
              .values({
                id: entry.id,
                catalogItemId: p.catalogItemId,
                name: entry.name,
                extraPrice: entry.extraPrice.toFixed(2),
                createdBy: actorId,
                updatedBy: actorId,
              })
              .compile(),
          );
        }
      }

      for (const old of existing) {
        if (!keptIds.has(old.id)) {
          await tx.execute(sqlSoftDelete(ItemModifierTable, old.id, actorId));
        }
      }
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
