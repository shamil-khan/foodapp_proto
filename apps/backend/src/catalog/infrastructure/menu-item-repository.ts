import {
  BranchMenuOverrideTable,
  CategoryTable,
  type DbExecutor,
  ItemModifierTable,
  type KdsRoutingTarget,
  MenuItemTable,
  type PriceApprovalStatus,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import {
  type BranchOverrideProposalOutcome,
  MenuItemAggregate,
} from '@/catalog/domain/menu-item-aggregate';
import type { EventBus } from '@/core/application/event-bus';

export class MenuItemRepository {
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async loadAggregate(menuItemId: string): Promise<MenuItemAggregate | null> {
    const mCols = MenuItemTable.cols;
    const item = await this.uow.queryOne(
      sqlSelect(MenuItemTable).whereEq(mCols.id, menuItemId).activeOnly().compile(),
    );
    if (!item) return null;

    const cCols = CategoryTable.cols;
    const cat = await this.uow.queryOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.brandId,
        ])
        .whereEq(cCols.id, item.categoryId)
        .activeOnly()
        .compile(),
    );
    if (!cat) return null;

    const modCols = ItemModifierTable.cols;
    const mods = await this.uow.queryMany(
      sqlSelect(ItemModifierTable)
        .select([
          modCols.id,
          modCols.name,
          modCols.extraPrice,
        ])
        .whereEq(modCols.menuItemId, item.id)
        .activeOnly()
        .compile(),
    );

    return MenuItemAggregate.fromState(
      item.id,
      {
        id: item.id,
        brandId: cat.brandId,
        categoryId: item.categoryId,
        branchId: item.branchId,
        name: item.name,
        description: item.description,
        basePrice: Number.parseFloat(item.basePrice),
        vatRate: Number.parseFloat(item.vatRate),
        imageUrl: item.imageUrl,
        allergenFlags: [
          ...(item.allergenFlags ?? []),
        ],
        ingredientTags: [
          ...(item.ingredientTags ?? []),
        ],
        kdsTarget: item.kdsTarget as KdsRoutingTarget,
        isActive: item.isActive,
        isDeleted: false,
        modifiers: mods.map((m) => ({
          id: m.id,
          name: m.name,
          extraPrice: Number.parseFloat(m.extraPrice),
        })),
      },
      item.rowVersion,
    );
  }

  async saveAggregate(params: {
    readonly aggregate: MenuItemAggregate;
    readonly mode: 'CREATE' | 'UPDATE' | 'DELETE' | 'REPLACE_MODIFIERS';
    readonly actorId: string;
    readonly expectedRowVersion?: number;
  }): Promise<boolean> {
    const snap = params.aggregate.snapshot;
    const events = params.aggregate.pullDomainEvents();
    const mCols = MenuItemTable.cols;

    const persisted = await this.uow.transaction(async (tx) => {
      if (params.mode === 'CREATE') {
        await tx.execute(
          sqlInsert(MenuItemTable)
            .values({
              id: snap.id,
              categoryId: snap.categoryId,
              branchId: snap.branchId,
              name: snap.name,
              description: snap.description,
              basePrice: snap.basePrice.toFixed(2),
              vatRate: snap.vatRate.toFixed(2),
              imageUrl: snap.imageUrl,
              allergenFlags: snap.allergenFlags,
              ingredientTags: snap.ingredientTags,
              kdsTarget: snap.kdsTarget,
              isActive: snap.isActive,
              createdBy: params.actorId,
              updatedBy: params.actorId,
            })
            .compile(),
        );
        return true;
      }

      if (params.mode === 'UPDATE') {
        const upd = sqlUpdate(MenuItemTable)
          .set({
            categoryId: snap.categoryId,
            name: snap.name,
            description: snap.description,
            basePrice: snap.basePrice.toFixed(2),
            vatRate: snap.vatRate.toFixed(2),
            imageUrl: snap.imageUrl,
            allergenFlags: snap.allergenFlags,
            ingredientTags: snap.ingredientTags,
            kdsTarget: snap.kdsTarget,
            isActive: snap.isActive,
          })
          .withAuditBump(params.actorId)
          .whereEq(mCols.id, snap.id)
          .whereNull(mCols.deletedAt);

        if (params.expectedRowVersion !== undefined) {
          upd.whereEq(mCols.rowVersion, params.expectedRowVersion);
        }
        return (await tx.execute(upd.compile())) === 1;
      }

      if (params.mode === 'DELETE') {
        await this.softDeleteItemGraphInTx(tx, snap.id, params.actorId);
        return true;
      }

      await this.syncItemModifiersInTx(tx, snap.id, snap.modifiers, params.actorId);
      return true;
    });

    if (persisted && events.length > 0) {
      await this.eventBus.publish(events);
    }
    return persisted;
  }

  private async softDeleteItemGraphInTx(
    tx: DbExecutor,
    menuItemId: string,
    actorId: string,
  ): Promise<void> {
    await tx.execute(sqlSoftDelete(MenuItemTable, menuItemId, actorId));
    const modCols = ItemModifierTable.cols;
    const ovCols = BranchMenuOverrideTable.cols;

    const mods = await tx.queryMany(
      sqlSelect(ItemModifierTable)
        .select([
          modCols.id,
        ])
        .whereEq(modCols.menuItemId, menuItemId)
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
        .whereEq(ovCols.menuItemId, menuItemId)
        .activeOnly()
        .compile(),
    );
    for (const ov of overrides) {
      await tx.execute(sqlSoftDelete(BranchMenuOverrideTable, ov.id, actorId));
    }
  }

  private async syncItemModifiersInTx(
    tx: DbExecutor,
    menuItemId: string,
    modifiers: MenuItemAggregate['snapshot']['modifiers'],
    actorId: string,
  ): Promise<void> {
    const modCols = ItemModifierTable.cols;
    const existing = await tx.queryMany(
      sqlSelect(ItemModifierTable)
        .select([
          modCols.id,
        ])
        .whereEq(modCols.menuItemId, menuItemId)
        .activeOnly()
        .compile(),
    );
    const existingIds = new Set(existing.map((e) => e.id));
    const keptIds = new Set<string>();

    for (const entry of modifiers) {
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
              menuItemId,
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
  }

  async loadBranchOverride(
    branchId: string,
    menuItemId: string,
  ): Promise<{
    readonly id: string;
    readonly approvalStatus: PriceApprovalStatus;
    readonly pendingPriceOverride: string | null;
  } | null> {
    const oCols = BranchMenuOverrideTable.cols;
    const row = await this.uow.queryOne(
      sqlSelect(BranchMenuOverrideTable)
        .select([
          oCols.id,
          oCols.approvalStatus,
          oCols.pendingPriceOverride,
        ])
        .whereEq(oCols.branchId, branchId)
        .whereEq(oCols.menuItemId, menuItemId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;
    return {
      id: row.id,
      approvalStatus: row.approvalStatus as PriceApprovalStatus,
      pendingPriceOverride: row.pendingPriceOverride,
    };
  }

  private async upsertBranchOverrideInTx(
    tx: DbExecutor,
    menuItemId: string,
    outcome: BranchOverrideProposalOutcome,
    actorId: string,
  ): Promise<void> {
    const oCols = BranchMenuOverrideTable.cols;
    const existing = await tx.queryOne(
      sqlSelect(BranchMenuOverrideTable)
        .select([
          oCols.id,
        ])
        .whereEq(oCols.branchId, outcome.branchId)
        .whereEq(oCols.menuItemId, menuItemId)
        .activeOnly()
        .compile(),
    );

    const priceOverrideStr = outcome.priceOverride?.toFixed(2) ?? null;
    const pendingPriceStr = outcome.pendingPriceOverride?.toFixed(2) ?? null;

    if (existing) {
      await tx.execute(
        sqlUpdate(BranchMenuOverrideTable)
          .set({
            isIncluded: outcome.isIncluded,
            isAvailable: outcome.isAvailable,
            priceOverride: outcome.hasPriceChange ? priceOverrideStr : undefined,
            pendingPriceOverride: outcome.hasPriceChange ? pendingPriceStr : undefined,
            approvalStatus: outcome.hasPriceChange ? outcome.approvalStatus : undefined,
            requestedByStaffId: actorId,
          })
          .withAuditBump(actorId)
          .whereEq(oCols.id, existing.id)
          .whereNull(oCols.deletedAt)
          .compile(),
      );
      return;
    }

    await tx.execute(
      sqlInsert(BranchMenuOverrideTable)
        .values({
          branchId: outcome.branchId,
          menuItemId,
          isIncluded: outcome.isIncluded ?? outcome.defaultIncluded,
          isAvailable: outcome.isAvailable ?? true,
          priceOverride: priceOverrideStr,
          pendingPriceOverride: pendingPriceStr,
          approvalStatus: outcome.approvalStatus,
          requestedByStaffId: actorId,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .compile(),
    );
  }

  async saveBranchOverride(params: {
    readonly aggregate: MenuItemAggregate;
    readonly outcome: BranchOverrideProposalOutcome;
    readonly actorId: string;
  }): Promise<void> {
    const events = params.aggregate.pullDomainEvents();

    await this.uow.transaction(async (tx) => {
      await this.upsertBranchOverrideInTx(tx, params.aggregate.id, params.outcome, params.actorId);
    });

    if (events.length > 0) {
      await this.eventBus.publish(events);
    }
  }

  async saveReviewedBranchOverride(params: {
    readonly aggregate: MenuItemAggregate;
    readonly overrideRowId: string;
    readonly review: {
      readonly priceOverride?: string;
      readonly approvalStatus: 'APPROVED' | 'REJECTED';
      readonly reviewNote: string | null;
    };
    readonly actorId: string;
  }): Promise<void> {
    const events = params.aggregate.pullDomainEvents();
    const oCols = BranchMenuOverrideTable.cols;

    await this.uow.transaction(async (tx) => {
      await tx.execute(
        sqlUpdate(BranchMenuOverrideTable)
          .set({
            priceOverride: params.review.priceOverride,
            pendingPriceOverride: null,
            approvalStatus: params.review.approvalStatus,
            reviewedByStaffId: params.actorId,
            reviewNote: params.review.reviewNote,
          })
          .withAuditBump(params.actorId)
          .whereEq(oCols.id, params.overrideRowId)
          .whereNull(oCols.deletedAt)
          .compile(),
      );
    });

    if (events.length > 0) {
      await this.eventBus.publish(events);
    }
  }
}
