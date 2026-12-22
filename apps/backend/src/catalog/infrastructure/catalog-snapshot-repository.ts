import {
  BranchMenuOverrideTable,
  BrandBranchTable,
  BrandTable,
  CatalogBranchProjectionTable,
  CategoryTable,
  type DbExecutor,
  type MenuSelectionMode as DbMenuSelectionMode,
  ItemModifierTable,
  type KdsRoutingTarget,
  MenuItemTable,
  MenuSnapshotTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import {
  computeEffectiveItemPrice,
  isItemVisibleInBranchMenu,
} from '@/catalog/domain/catalog-entities';
import type { MenuSelectionMode } from '@/catalog/domain/catalog-events';
import {
  type CompiledMenuSnapshot,
  MenuSnapshotBuilder,
  type SnapshotModifierDto,
} from '@/catalog/domain/menu-snapshot-builder';

// Maps domain MenuSelectionMode ('OPT_IN_ONLY') to DB enum ('OPT_IN_ONLY')
function toDbSelectionMode(mode: MenuSelectionMode): DbMenuSelectionMode {
  return mode === 'OPT_IN_ONLY' ? 'OPT_IN_ONLY' : 'OPT_OUT_DEFAULT';
}

// Maps DB MenuSelectionMode ('OPT_IN_ONLY') to domain enum ('OPT_IN_ONLY')
function toDomainSelectionMode(mode: string): MenuSelectionMode {
  return mode === 'OPT_IN_ONLY' ? 'OPT_IN_ONLY' : 'OPT_OUT_DEFAULT';
}

export class CatalogSnapshotRepository {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async findBranchProjection(branchId: string): Promise<{
    branchId: string;
    brandId: string;
    menuSelectionMode: MenuSelectionMode;
  } | null> {
    const bCols = CatalogBranchProjectionTable.cols;
    const row = await this.uow.queryOne(
      sqlSelect(CatalogBranchProjectionTable)
        .select([
          bCols.branchId,
          bCols.brandId,
          bCols.menuSelectionMode,
        ])
        .whereEq(bCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;
    return {
      branchId: row.branchId,
      brandId: row.brandId,
      menuSelectionMode: toDomainSelectionMode(row.menuSelectionMode),
    };
  }

  async listActiveBranchIdsForBrand(brandId: string): Promise<string[]> {
    const cCols = CatalogBranchProjectionTable.cols;
    const rows = await this.uow.queryMany(
      sqlSelect(CatalogBranchProjectionTable)
        .select([
          cCols.branchId,
        ])
        .whereEq(cCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return rows.map((r) => r.branchId);
  }

  async ensureBranchProjection(
    params: {
      readonly branchId: string;
      readonly brandId: string;
      readonly menuSelectionMode: MenuSelectionMode;
      readonly actorId: string;
    },
    tx: DbExecutor = this.uow,
  ): Promise<void> {
    const cCols = CatalogBranchProjectionTable.cols;
    const existing = sqlSelect(CatalogBranchProjectionTable)
      .select([
        cCols.id,
      ])
      .whereEq(cCols.branchId, params.branchId)
      .compile();

    if (await tx.exists(existing)) return;

    const bCols = BrandBranchTable.cols;
    const rCols = BrandTable.cols;
    const branchRow = await tx.queryOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.name,
          bCols.postcodeSector,
          bCols.menuSelectionMode,
        ])
        .whereEq(bCols.id, params.branchId)
        .activeOnly()
        .compile(),
    );
    if (!branchRow) return;
    const brandRow = await tx.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.name,
          rCols.countryCode,
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, params.brandId)
        .compile(),
    );

    await tx.execute(
      sqlInsert(CatalogBranchProjectionTable)
        .values({
          branchId: params.branchId,
          brandId: params.brandId,
          brandName: brandRow?.name ?? 'Brand',
          countryCode: brandRow?.countryCode ?? 'GB',
          currencyCode: brandRow?.currencyCode ?? 'GBP',
          branchName: branchRow?.name ?? 'Main Branch',
          postcodeSector: branchRow?.postcodeSector ?? 'SW1A',
          menuSelectionMode:
            branchRow.menuSelectionMode ?? toDbSelectionMode(params.menuSelectionMode),
          createdBy: params.actorId,
          updatedBy: params.actorId,
        })
        .compile(),
    );
  }

  async updateBranchProjectionSelectionMode(
    params: {
      readonly branchId: string;
      readonly menuSelectionMode: MenuSelectionMode;
      readonly actorId: string;
    },
    tx: DbExecutor = this.uow,
  ): Promise<void> {
    const cCols = CatalogBranchProjectionTable.cols;
    await tx.execute(
      sqlUpdate(CatalogBranchProjectionTable)
        .set({
          menuSelectionMode: toDbSelectionMode(params.menuSelectionMode),
        })
        .withAuditBump(params.actorId)
        .whereEq(cCols.branchId, params.branchId)
        .whereNull(cCols.deletedAt)
        .compile(),
    );
  }

  private async fetchModifiersByItem(
    itemIds: readonly string[],
    tx: DbExecutor = this.uow,
  ): Promise<Map<string, SnapshotModifierDto[]>> {
    const modsByItem = new Map<string, SnapshotModifierDto[]>();
    if (itemIds.length === 0) return modsByItem;

    const modCols = ItemModifierTable.cols;
    const modQuery = sqlSelect(ItemModifierTable)
      .select([
        modCols.id,
        modCols.menuItemId,
        modCols.name,
        modCols.extraPrice,
      ])
      .whereIn(modCols.menuItemId, itemIds)
      .activeOnly()
      .compile();

    const modifiers = await tx.queryMany(modQuery);

    for (const mod of modifiers) {
      const list = modsByItem.get(mod.menuItemId) ?? [];
      list.push({
        id: mod.id,
        name: mod.name,
        extraPrice: Number.parseFloat(mod.extraPrice),
      });
      modsByItem.set(mod.menuItemId, list);
    }

    return modsByItem;
  }

  private async populateBranchMenuGraph(params: {
    builder: MenuSnapshotBuilder;
    brandId: string;
    branchId: string;
    menuSelectionMode: MenuSelectionMode;
    tx?: DbExecutor;
  }): Promise<void> {
    const exec = params.tx ?? this.uow;

    const cCols = CategoryTable.cols;
    const catQuery = sqlSelect(CategoryTable)
      .select([
        cCols.id,
        cCols.name,
        cCols.sortWeight,
      ])
      .whereEq(cCols.brandId, params.brandId)
      .activeOnly()
      .orderBy(cCols.sortWeight, 'ASC')
      .compile();

    const categories = await exec.queryMany(catQuery);
    if (categories.length === 0) return;

    for (const cat of categories) {
      params.builder.addCategory(cat.id, cat.name, cat.sortWeight);
    }

    const mCols = MenuItemTable.cols;
    const itemQuery = sqlSelect(MenuItemTable)
      .select([
        mCols.id,
        mCols.categoryId,
        mCols.branchId,
        mCols.name,
        mCols.description,
        mCols.basePrice,
        mCols.vatRate,
        mCols.allergenFlags,
        mCols.ingredientTags,
        mCols.kdsTarget,
        mCols.imageUrl,
      ])
      .whereIn(
        mCols.categoryId,
        categories.map((c) => c.id),
      )
      .whereEq(mCols.isActive, true)
      .activeOnly()
      .compile();

    const allItems = await exec.queryMany(itemQuery);
    const oCols = BranchMenuOverrideTable.cols;
    const overrideQuery = sqlSelect(BranchMenuOverrideTable)
      .select([
        oCols.menuItemId,
        oCols.isIncluded,
        oCols.isAvailable,
        oCols.priceOverride,
      ])
      .whereEq(oCols.branchId, params.branchId)
      .activeOnly()
      .compile();

    const overrides = await exec.queryMany(overrideQuery);
    const overrideMap = new Map(
      overrides.map((o) => [
        o.menuItemId,
        o,
      ]),
    );

    const visibleItems = allItems.filter((item) =>
      isItemVisibleInBranchMenu({
        branchId: params.branchId,
        menuSelectionMode: params.menuSelectionMode,
        itemBranchId: item.branchId,
        override: overrideMap.get(item.id),
      }),
    );

    const modsByItem = await this.fetchModifiersByItem(
      visibleItems.map((i) => i.id),
      exec,
    );

    for (const item of visibleItems) {
      const ov = overrideMap.get(item.id);
      const basePrice = Number.parseFloat(item.basePrice);
      const effectivePrice = computeEffectiveItemPrice(basePrice, ov?.priceOverride);

      params.builder.addMenuItem(item.categoryId, {
        id: item.id,
        name: item.name,
        description: item.description,
        basePrice,
        effectivePrice,
        vatRate: Number.parseFloat(item.vatRate),
        allergenFlags: item.allergenFlags ?? [],
        ingredientTags: item.ingredientTags ?? [],
        kdsTarget: item.kdsTarget as KdsRoutingTarget,
        imageUrl: item.imageUrl,
        isBranchLocal: item.branchId === params.branchId,
        modifiers: modsByItem.get(item.id) ?? [],
      });
    }
  }

  private async persistCompiledSnapshot(
    branchId: string,
    compiled: CompiledMenuSnapshot,
    actorId: string,
    tx: DbExecutor = this.uow,
  ): Promise<void> {
    const sCols = MenuSnapshotTable.cols;
    const existingSnap = sqlSelect(MenuSnapshotTable)
      .select([
        sCols.id,
      ])
      .whereEq(sCols.branchId, branchId)
      .compile();

    if (await tx.exists(existingSnap)) {
      const updateSnap = sqlUpdate(MenuSnapshotTable)
        .set({
          versionHash: compiled.versionHash,
          serializedMenu: compiled as unknown as Record<string, unknown>,
        })
        .withAuditBump(actorId)
        .whereEq(sCols.branchId, branchId)
        .compile();

      await tx.execute(updateSnap);
      return;
    }

    const insertSnap = sqlInsert(MenuSnapshotTable)
      .values({
        branchId,
        versionHash: compiled.versionHash,
        serializedMenu: compiled as unknown as Record<string, unknown>,
        createdBy: actorId,
        updatedBy: actorId,
      })
      .compile();

    await tx.execute(insertSnap);
  }

  async rebuildAndPersistSnapshot(
    branchId: string,
    actorId: string,
    tx: DbExecutor = this.uow,
  ): Promise<CompiledMenuSnapshot | null> {
    const pCols = CatalogBranchProjectionTable.cols;
    const projQuery = sqlSelect(CatalogBranchProjectionTable)
      .select([
        pCols.branchId,
        pCols.brandId,
        pCols.brandName,
        pCols.countryCode,
        pCols.currencyCode,
        pCols.branchName,
        pCols.postcodeSector,
        pCols.menuSelectionMode,
      ])
      .whereEq(pCols.branchId, branchId)
      .activeOnly()
      .compile();
    let branch = await tx.queryOne(projQuery);
    if (!branch) {
      const bCols = BrandBranchTable.cols;
      const bRow = await tx.queryOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.id,
            bCols.brandId,
            bCols.menuSelectionMode,
          ])
          .whereEq(bCols.id, branchId)
          .activeOnly()
          .compile(),
      );
      if (!bRow) return null;
      await this.ensureBranchProjection(
        {
          branchId: bRow.id,
          brandId: bRow.brandId,
          menuSelectionMode: toDomainSelectionMode(bRow.menuSelectionMode),
          actorId,
        },
        tx,
      );
      branch = await tx.queryOne(projQuery);
      if (!branch) return null;
    }
    const builder = new MenuSnapshotBuilder().setBranchContext({
      brandId: branch.brandId,
      branchId: branch.branchId,
      brandName: branch.brandName,
      countryCode: branch.countryCode,
      currencyCode: branch.currencyCode,
      branchName: branch.branchName,
      postcodeSector: branch.postcodeSector,
    });
    await this.populateBranchMenuGraph({
      builder,
      brandId: branch.brandId,
      branchId: branch.branchId,
      menuSelectionMode: toDomainSelectionMode(branch.menuSelectionMode),
      tx,
    });
    const compiled = builder.build();
    await this.persistCompiledSnapshot(branchId, compiled, actorId, tx);
    return compiled;
  }

  async findCompiledSnapshot(branchId: string): Promise<CompiledMenuSnapshot | null> {
    const sCols = MenuSnapshotTable.cols;
    const q = sqlSelect(MenuSnapshotTable)
      .select([
        sCols.serializedMenu,
      ])
      .whereEq(sCols.branchId, branchId)
      .activeOnly()
      .compile();
    const row = await this.uow.queryOne(q);
    return (row?.serializedMenu as unknown as CompiledMenuSnapshot) ?? null;
  }
}
