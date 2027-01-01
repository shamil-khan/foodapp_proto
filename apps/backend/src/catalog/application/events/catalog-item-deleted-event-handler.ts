import {
  BranchCatalogOverrideTable,
  CatalogItemTable,
  ItemModifierTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { CatalogItemDeletedPayload } from '@/catalog/domain/catalog-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler soft-deleting MenuItem, modifiers, and overrides on CatalogItemDeleted
export class CatalogItemDeletedEventHandler implements EventHandler<CatalogItemDeletedPayload> {
  public static readonly CONSUMER_NAME = 'CatalogItemDeletedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CatalogItemDeletedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const modCols = ItemModifierTable.cols;
    const ovCols = BranchCatalogOverrideTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CatalogItemDeletedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CatalogItemDeletedEventHandler.CONSUMER_NAME,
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

      await tx.execute(sqlSoftDelete(CatalogItemTable, p.catalogItemId, actorId));

      const mods = await tx.queryMany(
        sqlSelect(ItemModifierTable)
          .select([
            modCols.id,
          ])
          .whereEq(modCols.catalogItemId, p.catalogItemId)
          .activeOnly()
          .compile(),
      );
      for (const mod of mods) {
        await tx.execute(sqlSoftDelete(ItemModifierTable, mod.id, actorId));
      }

      const overrides = await tx.queryMany(
        sqlSelect(BranchCatalogOverrideTable)
          .select([
            ovCols.id,
          ])
          .whereEq(ovCols.catalogItemId, p.catalogItemId)
          .activeOnly()
          .compile(),
      );
      for (const ov of overrides) {
        await tx.execute(sqlSoftDelete(BranchCatalogOverrideTable, ov.id, actorId));
      }
    });
  }
}
