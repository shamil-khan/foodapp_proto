import {
  BranchCatalogOverrideTable,
  CatalogItemTable,
  CategoryTable,
  ItemModifierTable,
  PricingPolicyTable,
  ProcessedEventTable,
  sqlDelete,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

export interface CompensationCatalogPayload {
  readonly brandId: string;
  readonly branchId: string;
}

// Idempotent compensation EventHandler purging seeded catalog rows using type-safe sqlDelete builders
export class BrandCompensationEventHandler implements EventHandler<CompensationCatalogPayload> {
  public static readonly CONSUMER_NAME = 'BrandCompensationEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CompensationCatalogPayload>): Promise<void> {
    const { brandId } = event.payload;
    const pCols = ProcessedEventTable.cols;
    const cCols = CategoryTable.cols;
    const mCols = CatalogItemTable.cols;
    const modCols = ItemModifierTable.cols;
    const ovCols = BranchCatalogOverrideTable.cols;
    const ppCols = PricingPolicyTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandCompensationEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandCompensationEventHandler.CONSUMER_NAME,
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

      const categories = await tx.queryMany(
        sqlSelect(CategoryTable)
          .select([
            cCols.id,
          ])
          .whereEq(cCols.brandId, brandId)
          .compile(),
      );
      const categoryIds = categories.map((c) => c.id);

      if (categoryIds.length > 0) {
        const items = await tx.queryMany(
          sqlSelect(CatalogItemTable)
            .select([
              mCols.id,
            ])
            .whereIn(mCols.categoryId, categoryIds)
            .compile(),
        );
        const itemIds = items.map((i) => i.id);

        if (itemIds.length > 0) {
          await tx.execute(
            sqlDelete(BranchCatalogOverrideTable).whereIn(ovCols.catalogItemId, itemIds).compile(),
          );
          await tx.execute(
            sqlDelete(ItemModifierTable).whereIn(modCols.catalogItemId, itemIds).compile(),
          );
          await tx.execute(sqlDelete(CatalogItemTable).whereIn(mCols.id, itemIds).compile());
        }

        await tx.execute(sqlDelete(CategoryTable).whereEq(cCols.brandId, brandId).compile());
      }

      await tx.execute(sqlDelete(PricingPolicyTable).whereEq(ppCols.brandId, brandId).compile());
    });
  }
}
