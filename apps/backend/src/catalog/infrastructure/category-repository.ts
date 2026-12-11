import {
  CategoryTable,
  MenuItemTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import type { EventBus } from '@/core/application/event-bus';

export class CategoryRepository {
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async findById(categoryId: string): Promise<{
    id: string;
    brandId: string;
  } | null> {
    const cCols = CategoryTable.cols;
    return this.uow.queryOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.brandId,
        ])
        .whereEq(cCols.id, categoryId)
        .activeOnly()
        .compile(),
    );
  }

  async findByName(
    brandId: string,
    name: string,
  ): Promise<{
    id: string;
    name: string;
  } | null> {
    const cCols = CategoryTable.cols;
    return this.uow.queryOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.name,
        ])
        .whereEq(cCols.brandId, brandId)
        .whereILike(cCols.name, name)
        .activeOnly()
        .compile(),
    );
  }

  async loadAggregate(categoryId: string): Promise<CategoryAggregate | null> {
    const cCols = CategoryTable.cols;
    const row = await this.uow.queryOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.brandId,
          cCols.name,
          cCols.sortWeight,
          cCols.rowVersion,
        ])
        .whereEq(cCols.id, categoryId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;

    return CategoryAggregate.fromState(
      row.id,
      {
        id: row.id,
        brandId: row.brandId,
        name: row.name,
        sortWeight: row.sortWeight,
        isDeleted: false,
      },
      row.rowVersion,
    );
  }

  async hasActiveItems(categoryId: string): Promise<boolean> {
    const mCols = MenuItemTable.cols;
    return this.uow.exists(
      sqlSelect(MenuItemTable)
        .select([
          mCols.id,
        ])
        .whereEq(mCols.categoryId, categoryId)
        .activeOnly()
        .take(1)
        .compile(),
    );
  }

  async saveAggregate(params: {
    readonly aggregate: CategoryAggregate;
    readonly mode: 'CREATE' | 'UPDATE' | 'DELETE';
    readonly actorId: string;
  }): Promise<void> {
    const snap = params.aggregate.snapshot;
    const events = params.aggregate.pullDomainEvents();
    const cCols = CategoryTable.cols;

    await this.uow.transaction(async (tx) => {
      if (params.mode === 'CREATE') {
        await tx.execute(
          sqlInsert(CategoryTable)
            .values({
              id: snap.id,
              brandId: snap.brandId,
              name: snap.name,
              sortWeight: snap.sortWeight,
              createdBy: params.actorId,
              updatedBy: params.actorId,
            })
            .compile(),
        );
        return;
      }

      if (params.mode === 'UPDATE') {
        await tx.execute(
          sqlUpdate(CategoryTable)
            .set({
              name: snap.name,
              sortWeight: snap.sortWeight,
            })
            .withAuditBump(params.actorId)
            .whereEq(cCols.id, snap.id)
            .whereNull(cCols.deletedAt)
            .compile(),
        );
        return;
      }

      await tx.execute(sqlSoftDelete(CategoryTable, snap.id, params.actorId));
    });

    if (events.length > 0) {
      await this.eventBus.publish(events);
    }
  }
}
