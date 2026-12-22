import {
  BranchMenuOverrideTable,
  ItemModifierTable,
  MenuItemTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { MenuItemDeletedPayload } from '@/catalog/domain/catalog-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler soft-deleting MenuItem, modifiers, and overrides on MenuItemDeleted
export class MenuItemDeletedEventHandler implements EventHandler<MenuItemDeletedPayload> {
  public static readonly CONSUMER_NAME = 'MenuItemDeletedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<MenuItemDeletedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const modCols = ItemModifierTable.cols;
    const ovCols = BranchMenuOverrideTable.cols;
    const claimId = consumerScopedEventId(event.eventId, MenuItemDeletedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: MenuItemDeletedEventHandler.CONSUMER_NAME,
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

      await tx.execute(sqlSoftDelete(MenuItemTable, p.menuItemId, actorId));

      const mods = await tx.queryMany(
        sqlSelect(ItemModifierTable)
          .select([
            modCols.id,
          ])
          .whereEq(modCols.menuItemId, p.menuItemId)
          .activeOnly()
          .compile(),
      );
      for (const mod of mods) {
        await tx.execute(sqlSoftDelete(ItemModifierTable, mod.id, actorId));
      }

      const overrides = await tx.queryMany(
        sqlSelect(BranchMenuOverrideTable)
          .select([
            ovCols.id,
          ])
          .whereEq(ovCols.menuItemId, p.menuItemId)
          .activeOnly()
          .compile(),
      );
      for (const ov of overrides) {
        await tx.execute(sqlSoftDelete(BranchMenuOverrideTable, ov.id, actorId));
      }
    });
  }
}
