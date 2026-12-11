import {
  CatalogBranchProjectionTable,
  CategoryTable,
  type DbExecutor,
  MenuSnapshotTable,
  PricingPolicyTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import { MenuSnapshotBuilder } from '@/catalog/domain/menu-snapshot-builder';
import { CatalogSnapshotRepository } from '@/catalog/infrastructure/catalog-snapshot-repository';
import { CategoryRepository } from '@/catalog/infrastructure/category-repository';
import { MenuItemRepository } from '@/catalog/infrastructure/menu-item-repository';
import { PricingPolicyRepository } from '@/catalog/infrastructure/pricing-policy-repository';
import type { EventBus } from '@/core/application/event-bus';

/**
 * Single DI-registered persistence facade grouping aggregate-scoped catalog repositories
 * (`categories`, `pricingPolicies`, `menuItems`, `snapshots`) so `catalog-module.ts`
 * avoids multi-token DI bloat while keeping each repository small and single-purpose.
 */
export class CatalogRepository {
  readonly categories: CategoryRepository;
  readonly pricingPolicies: PricingPolicyRepository;
  readonly menuItems: MenuItemRepository;
  readonly snapshots: CatalogSnapshotRepository;

  readonly getEffectivePricingPolicy: PricingPolicyRepository['getEffectivePolicy'];
  readonly findPricingPolicyId: PricingPolicyRepository['findPolicyId'];
  readonly savePricingPolicyAggregate: PricingPolicyRepository['saveAggregate'];
  readonly findCategoryById: CategoryRepository['findById'];
  readonly findCategoryByName: CategoryRepository['findByName'];
  readonly loadCategoryAggregate: CategoryRepository['loadAggregate'];
  readonly categoryHasActiveItems: CategoryRepository['hasActiveItems'];
  readonly saveCategoryAggregate: CategoryRepository['saveAggregate'];
  readonly findBranchProjection: CatalogSnapshotRepository['findBranchProjection'];
  readonly listActiveBranchIdsForBrand: CatalogSnapshotRepository['listActiveBranchIdsForBrand'];
  readonly ensureBranchProjection: CatalogSnapshotRepository['ensureBranchProjection'];
  readonly updateBranchProjectionSelectionMode: CatalogSnapshotRepository['updateBranchProjectionSelectionMode'];
  readonly loadMenuItemAggregate: MenuItemRepository['loadAggregate'];
  readonly saveMenuItemAggregate: MenuItemRepository['saveAggregate'];
  readonly loadBranchMenuOverride: MenuItemRepository['loadBranchOverride'];
  readonly saveBranchMenuOverride: MenuItemRepository['saveBranchOverride'];
  readonly saveReviewedBranchOverride: MenuItemRepository['saveReviewedBranchOverride'];
  readonly rebuildAndPersistSnapshot: CatalogSnapshotRepository['rebuildAndPersistSnapshot'];
  readonly getPersistedSnapshot: CatalogSnapshotRepository['getPersistedSnapshot'];

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.categories = new CategoryRepository(uow, eventBus);
    this.pricingPolicies = new PricingPolicyRepository(uow, eventBus);
    this.menuItems = new MenuItemRepository(uow, eventBus);
    this.snapshots = new CatalogSnapshotRepository(uow);

    this.getEffectivePricingPolicy = this.pricingPolicies.getEffectivePolicy.bind(
      this.pricingPolicies,
    );
    this.findPricingPolicyId = this.pricingPolicies.findPolicyId.bind(this.pricingPolicies);
    this.savePricingPolicyAggregate = this.pricingPolicies.saveAggregate.bind(this.pricingPolicies);
    this.findCategoryById = this.categories.findById.bind(this.categories);
    this.findCategoryByName = this.categories.findByName.bind(this.categories);
    this.loadCategoryAggregate = this.categories.loadAggregate.bind(this.categories);
    this.categoryHasActiveItems = this.categories.hasActiveItems.bind(this.categories);
    this.saveCategoryAggregate = this.categories.saveAggregate.bind(this.categories);
    this.findBranchProjection = this.snapshots.findBranchProjection.bind(this.snapshots);
    this.listActiveBranchIdsForBrand = this.snapshots.listActiveBranchIdsForBrand.bind(
      this.snapshots,
    );
    this.ensureBranchProjection = this.snapshots.ensureBranchProjection.bind(this.snapshots);
    this.updateBranchProjectionSelectionMode =
      this.snapshots.updateBranchProjectionSelectionMode.bind(this.snapshots);
    this.loadMenuItemAggregate = this.menuItems.loadAggregate.bind(this.menuItems);
    this.saveMenuItemAggregate = this.menuItems.saveAggregate.bind(this.menuItems);
    this.loadBranchMenuOverride = this.menuItems.loadBranchOverride.bind(this.menuItems);
    this.saveBranchMenuOverride = this.menuItems.saveBranchOverride.bind(this.menuItems);
    this.saveReviewedBranchOverride = this.menuItems.saveReviewedBranchOverride.bind(
      this.menuItems,
    );
    this.rebuildAndPersistSnapshot = this.snapshots.rebuildAndPersistSnapshot.bind(this.snapshots);
    this.getPersistedSnapshot = this.snapshots.getPersistedSnapshot.bind(this.snapshots);
  }

  /**
   * Seeds initial brand PricingPolicy, CatalogBranchProjection, default Category,
   * and compiled MenuSnapshot inside a caller-owned onboarding transaction.
   */
  async initializeBrandCatalogInTx(
    tx: DbExecutor,
    params: {
      readonly brandId: string;
      readonly brandName: string;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly branchId: string;
      readonly branchName: string;
      readonly postcodeSector: string;
      readonly isMultiBranchEnterprise: boolean;
      readonly actorId: string;
    },
  ): Promise<void> {
    await tx.execute(
      sqlInsert(PricingPolicyTable)
        .values({
          brandId: params.brandId,
          branchId: null,
          menuPricingMode: params.isMultiBranchEnterprise ? 'THRESHOLD_HYBRID' : 'BRANCH_DIRECT',
          maxDirectPriceDeltaPercent: params.isMultiBranchEnterprise ? '10.00' : '25.00',
          allowBranchLocalItems: true,
          createdBy: params.actorId,
          updatedBy: params.actorId,
        })
        .compile(),
    );

    await tx.execute(
      sqlInsert(CatalogBranchProjectionTable)
        .values({
          branchId: params.branchId,
          brandId: params.brandId,
          brandName: params.brandName,
          countryCode: params.countryCode,
          currencyCode: params.currencyCode,
          branchName: params.branchName,
          postcodeSector: params.postcodeSector,
          menuSelectionMode: 'ALL_BRAND_ITEMS',
          createdBy: params.actorId,
          updatedBy: params.actorId,
        })
        .compile(),
    );

    await tx.execute(
      sqlInsert(CategoryTable)
        .values({
          brandId: params.brandId,
          name: 'Main Menu',
          sortWeight: 1,
          createdBy: params.actorId,
          updatedBy: params.actorId,
        })
        .compile(),
    );

    const initialSnap = new MenuSnapshotBuilder()
      .setBranchContext({
        brandId: params.brandId,
        branchId: params.branchId,
        brandName: params.brandName,
        countryCode: params.countryCode,
        currencyCode: params.currencyCode,
        branchName: params.branchName,
        postcodeSector: params.postcodeSector,
      })
      .build();

    await tx.execute(
      sqlInsert(MenuSnapshotTable)
        .values({
          branchId: params.branchId,
          versionHash: initialSnap.versionHash,
          serializedMenu: initialSnap as unknown as Record<string, unknown>,
          createdBy: params.actorId,
          updatedBy: params.actorId,
        })
        .compile(),
    );
  }

  /**
   * Compensating rollback purge for failed brand onboarding sagas.
   */
  async purgeBrandCatalogInTx(tx: DbExecutor, brandId: string, branchId: string): Promise<void> {
    await tx.executeRaw(`DELETE FROM "MenuSnapshot" WHERE "branchId" = $1`, [
      branchId,
    ]);
    await tx.executeRaw(`DELETE FROM "CatalogBranchProjection" WHERE "branchId" = $1`, [
      branchId,
    ]);
    await tx.executeRaw(`DELETE FROM "Category" WHERE "brandId" = $1`, [
      brandId,
    ]);
    await tx.executeRaw(`DELETE FROM "PricingPolicy" WHERE "brandId" = $1`, [
      brandId,
    ]);
  }
}
