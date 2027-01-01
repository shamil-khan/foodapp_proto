import { describe, expect, it } from 'vitest';
import { BranchCatalogOverrideReviewedEventHandler } from '@/catalog/application/events/branch-catalog-override-reviewed-event-handler';
import { BranchCatalogOverrideUpsertedEventHandler } from '@/catalog/application/events/branch-catalog-override-upserted-event-handler';
import { BranchCatalogSyncSaga } from '@/catalog/application/events/branch-catalog-sync-saga';
import { BrandCompensationEventHandler } from '@/catalog/application/events/brand-compensation-event-handler';
import { BrandOnboardingEventHandler } from '@/catalog/application/events/brand-onboarding-event-handler';
import { CatalogItemDeletedEventHandler } from '@/catalog/application/events/catalog-item-deleted-event-handler';
import { CatalogItemUpsertedEventHandler } from '@/catalog/application/events/catalog-item-upserted-event-handler';
import { CategoryDeletedEventHandler } from '@/catalog/application/events/category-deleted-event-handler';
import { CategoryUpsertedEventHandler } from '@/catalog/application/events/category-upserted-event-handler';
import { ItemModifiersReplacedEventHandler } from '@/catalog/application/events/item-modifiers-replaced-event-handler';
import { PricingPolicyUpsertedEventHandler } from '@/catalog/application/events/pricing-policy-upserted-event-handler';
import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import { InMemoryEventBus } from '@/core/application/event-bus';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('catalog.event-handlers — Idempotent Read-Model Projections & Sync Saga', () => {
  it('replays CategoryUpserted and CatalogItemUpserted deterministically on aggregates', () => {
    const catRes = CategoryAggregate.create(
      'cat-replay-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'Wood-Fired Pizzas',
        sortWeight: 5,
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );
    expect(catRes.ok).toBe(true);
    if (!catRes.ok) return;

    catRes.value.updateDetails(
      {
        name: 'Artisan Pizzas',
        sortWeight: 2,
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );

    const catEvents = catRes.value.pullDomainEvents();
    const rehydratedCat = CategoryAggregate.empty('cat-replay-1');
    rehydratedCat.loadFromHistory(catEvents);
    expect(rehydratedCat.snapshot.name).toBe('Artisan Pizzas');
    expect(rehydratedCat.snapshot.sortWeight).toBe(2);

    const itemRes = CatalogItemAggregate.create(
      'item-replay-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        categoryId: 'cat-replay-1',
        name: 'Diavola',
        basePrice: 14.5,
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );
    expect(itemRes.ok).toBe(true);
    if (!itemRes.ok) return;

    itemRes.value.updateDetails(
      {
        basePrice: 15.25,
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );
    const itemEvents = itemRes.value.pullDomainEvents();
    const rehydratedItem = CatalogItemAggregate.empty('item-replay-1');
    rehydratedItem.loadFromHistory(itemEvents);
    expect(rehydratedItem.snapshot.basePrice).toBe(15.25);
  });

  it('projects category, item, modifier, policy, and override events once per consumerScopedEventId', async () => {
    const claimed = new Set<string>();
    let sqlWrites = 0;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
      queryMany: async () => [],
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const catUpsert = new CategoryUpsertedEventHandler(uow);
    const catEvent = {
      eventId: 'evt-cat-1',
      aggregateId: 'cat-1',
      aggregateType: 'CategoryAggregate',
      eventType: 'CategoryUpserted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        categoryId: 'cat-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'Sides',
        sortWeight: 10,
        isNew: true,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await catUpsert.execute(catEvent);
    await catUpsert.execute(catEvent);
    expect(sqlWrites).toBe(1);

    const catDelete = new CategoryDeletedEventHandler(uow);
    const catDelEvent = {
      eventId: 'evt-cat-del-1',
      aggregateId: 'cat-1',
      aggregateType: 'CategoryAggregate',
      eventType: 'CategoryDeleted',
      version: 2,
      occurredAt: new Date(),
      payload: {
        categoryId: 'cat-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await catDelete.execute(catDelEvent);
    await catDelete.execute(catDelEvent);
    expect(sqlWrites).toBe(2);

    const itemUpsert = new CatalogItemUpsertedEventHandler(uow);
    const itemEvent = {
      eventId: 'evt-item-1',
      aggregateId: 'item-1',
      aggregateType: 'CatalogItemAggregate',
      eventType: 'CatalogItemUpserted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        catalogItemId: 'item-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        categoryId: 'cat-1',
        branchId: null,
        name: 'Garlic Bread',
        description: null,
        basePrice: 5.5,
        vatRate: 20,
        imageUrl: null,
        allergenFlags: [
          'GLUTEN',
        ],
        ingredientTags: [
          '#garlic',
        ],
        kdsTarget: 'KITCHEN_SCREEN' as const,
        isActive: true,
        isNew: true,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await itemUpsert.execute(itemEvent);
    await itemUpsert.execute(itemEvent);
    expect(sqlWrites).toBe(3);

    const modHandler = new ItemModifiersReplacedEventHandler(uow);
    const modEvent = {
      eventId: 'evt-mod-1',
      aggregateId: 'item-1',
      aggregateType: 'CatalogItemAggregate',
      eventType: 'ItemModifiersReplaced',
      version: 2,
      occurredAt: new Date(),
      payload: {
        catalogItemId: 'item-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: null,
        modifiers: [
          {
            name: 'Extra Cheese',
            extraPrice: 1.5,
          },
        ],
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await modHandler.execute(modEvent);
    await modHandler.execute(modEvent);
    expect(sqlWrites).toBe(4);

    const itemDelete = new CatalogItemDeletedEventHandler(uow);
    const itemDelEvent = {
      eventId: 'evt-item-del-1',
      aggregateId: 'item-1',
      aggregateType: 'CatalogItemAggregate',
      eventType: 'CatalogItemDeleted',
      version: 3,
      occurredAt: new Date(),
      payload: {
        catalogItemId: 'item-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: null,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await itemDelete.execute(itemDelEvent);
    await itemDelete.execute(itemDelEvent);
    expect(sqlWrites).toBe(5);

    const policyHandler = new PricingPolicyUpsertedEventHandler(uow);
    const policyEvent = {
      eventId: 'evt-pol-1',
      aggregateId: 'pol-1',
      aggregateType: 'PricingPolicyAggregate',
      eventType: 'PricingPolicyUpserted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        policyId: 'pol-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: null,
        menuPricingMode: 'BRANCH_DIRECT' as const,
        maxDirectPriceDeltaPercent: 15,
        allowBranchLocalItems: true,
        maxDirectOrderDiscountPercent: 10,
        allowFullCompWaiveOff: false,
        requireReasonForCompOrDiscount: true,
        maxDirectRefundAmount: 25,
        isNew: true,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await policyHandler.execute(policyEvent);
    await policyHandler.execute(policyEvent);
    expect(sqlWrites).toBe(6);

    const overrideUpsert = new BranchCatalogOverrideUpsertedEventHandler(uow);
    const overrideEvent = {
      eventId: 'evt-ov-1',
      aggregateId: 'item-1',
      aggregateType: 'CatalogItemAggregate',
      eventType: 'BranchCatalogOverrideUpserted',
      version: 4,
      occurredAt: new Date(),
      payload: {
        catalogItemId: 'item-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        defaultIncluded: true,
        isIncluded: true,
        isAvailable: true,
        hasPriceChange: true,
        approvalStatus: 'APPROVED' as const,
        priceOverride: 6.0,
        pendingPriceOverride: null,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await overrideUpsert.execute(overrideEvent);
    await overrideUpsert.execute(overrideEvent);
    expect(sqlWrites).toBe(7);

    const overrideReview = new BranchCatalogOverrideReviewedEventHandler(uow);
    const reviewEvent = {
      eventId: 'evt-ov-rev-1',
      aggregateId: 'item-1',
      aggregateType: 'CatalogItemAggregate',
      eventType: 'BranchCatalogOverrideReviewed',
      version: 5,
      occurredAt: new Date(),
      payload: {
        catalogItemId: 'item-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        overrideRowId: 'ov-row-1',
        priceOverride: '6.00',
        approvalStatus: 'APPROVED' as const,
        reviewNote: 'Looks good',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await overrideReview.execute(reviewEvent);
    await overrideReview.execute(reviewEvent);
    expect(sqlWrites).toBe(8);
  });

  it('initializes brand catalog on BrandOnboarded, purges on compensation, and fans out BrandCatalogUpdated in BranchCatalogSyncSaga', async () => {
    const claimed = new Set<string>();
    const emitted: string[] = [];
    let sqlWrites = 0;

    const bus = new InMemoryEventBus();
    bus.subscribe('CatalogBrandOnboardingCompleted', async () => {
      emitted.push('CatalogBrandOnboardingCompleted');
    });
    bus.subscribe('BranchCatalogUpdated', async () => {
      emitted.push('BranchCatalogUpdated');
    });
    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });
    const onboarding = new BrandOnboardingEventHandler(uow, bus);
    await onboarding.execute({
      eventId: 'evt-cat-onboard-1',
      aggregateId: 'brand-1',
      aggregateType: 'BrandAggregate',
      eventType: 'BrandOnboarded',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-1',
        brandName: 'Test Brand',
        countryCode: 'GB',
        currencyCode: 'GBP',
        branchId: 'branch-1',
        branchName: 'Main Branch',
        postcodeSector: 'SW1A',
        brandType: 'SINGLE_BRANCH' as const,
        enableCustomerDiscounts: false,
        ownerStaffId: 'staff-1',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    });
    expect(sqlWrites).toBe(5);
    expect(emitted).toContain('CatalogBrandOnboardingCompleted');
    const compensation = new BrandCompensationEventHandler(uow);
    await compensation.execute({
      eventId: 'evt-cat-comp-1',
      aggregateId: 'brand-1',
      aggregateType: 'BrandOnboardingSaga',
      eventType: 'BrandOnboardingCompensationRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-1',
        branchId: 'branch-1',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    });
    expect(sqlWrites).toBe(6);
    const fakeSnapshotRepo = {
      listActiveBranchIdsForBrand: async () => [
        'branch-a',
        'branch-b',
      ],
      rebuildAndPersistSnapshot: async () => null,
      ensureBranchProjection: async () => {},
      updateBranchProjectionSelectionMode: async () => {},
    };
    const fakeSagaRepo = {} as PgSagaRepository;
    const fakeRedis = {
      isOpen: true,
      connect: async () => {},
      set: async () => 'OK',
    };
    const syncSaga = new BranchCatalogSyncSaga(
      uow,
      fakeSnapshotRepo as never,
      fakeRedis as never,
      fakeSagaRepo,
      bus,
    );
    await syncSaga.onBrandMenuUpdated({
      eventId: 'evt-brand-fanout-1',
      aggregateId: 'brand-1',
      aggregateType: 'CategoryAggregate',
      eventType: 'BrandCatalogUpdated',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-1',
        categoryId: 'cat-1',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });
    expect(emitted.filter((e) => e === 'BranchCatalogUpdated')).toHaveLength(2);
  });
});
