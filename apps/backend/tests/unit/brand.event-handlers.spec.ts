import { describe, expect, it } from 'vitest';
import { BranchCreatedEventHandler } from '@/brand/application/events/branch-created-event-handler';
import { BranchSettingsUpdatedEventHandler } from '@/brand/application/events/branch-settings-updated-event-handler';
import { BranchStatusUpdatedEventHandler } from '@/brand/application/events/branch-status-updated-event-handler';
import { BrandOnboardingSaga } from '@/brand/application/events/brand-onboarding-saga';
import { BrandRegisteredEventHandler } from '@/brand/application/events/brand-registered-event-handler';
import { BrandStatusUpdatedByAdminEventHandler } from '@/brand/application/events/brand-status-updated-by-admin-event-handler';
import { TakeawayWhitelistReviewedEventHandler } from '@/brand/application/events/takeaway-whitelist-reviewed-event-handler';
import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import { InMemoryEventBus } from '@/core/application/event-bus';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('brand.event-handlers — Idempotent Read-Model Projections & Deterministic Event Replay', () => {
  it('replays BranchSettingsUpdated and TakeawayWhitelistReviewed deterministically on BranchAggregate', () => {
    const createdRes = BranchAggregate.create(
      'branch-replay-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        brandName: 'Pizza Hut UK',
        countryCode: 'GB',
        currencyCode: 'GBP',
        name: 'Clifton',
        city: 'Bristol',
        brandType: 'HOME_KITCHEN',
        postcodeSector: 'BS8',
        streetAddress: '12 Queens Rd',
        contactPersonName: 'Tom',
        contactPersonPhone: '+44-117-496-0001',
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );
    expect(createdRes.ok).toBe(true);
    if (!createdRes.ok) return;

    createdRes.value.updateSettings(
      {
        supportsTakeaway: true,
        homePickupPrivacyMode: 'WHITELIST',
        catalogSelectionMode: 'OPT_IN_ONLY',
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );
    createdRes.value.reviewTakeawayWhitelist(SEED_IDS.CUSTOMER_ALICE, 'APPROVED', {
      actorId: SEED_IDS.TOM_STAFF,
    });

    const events = createdRes.value.pullDomainEvents();
    const rehydrated = BranchAggregate.empty('branch-replay-1');
    rehydrated.loadFromHistory(events);

    expect(rehydrated.snapshot.supportsTakeaway).toBe(true);
    expect(rehydrated.snapshot.homePickupPrivacyMode).toBe('WHITELIST');
    expect(rehydrated.snapshot.catalogSelectionMode).toBe('OPT_IN_ONLY');
    expect(rehydrated.snapshot.approvedTakeawayUserIds).toEqual([
      {
        userId: SEED_IDS.CUSTOMER_ALICE,
        status: 'APPROVED',
      },
    ]);
  });

  it('projects BrandRegistered and BrandStatusUpdatedByAdmin once per consumerScopedEventId', async () => {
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
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const regHandler = new BrandRegisteredEventHandler(uow, new InMemoryEventBus());
    const regEvent = {
      eventId: 'evt-brand-reg-1',
      aggregateId: 'brand-new-1',
      aggregateType: 'BrandAggregate',
      eventType: 'BrandRegistered',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-new-1',
        brandName: 'Bristol Bakes',
        brandHandle: 'bristol-bakes',
        countryCode: 'GB',
        currencyCode: 'GBP',
        logoUrl: null,
        description: null,
        layoutTemplateId: 'home_creator_warm_v1',
        branchId: 'branch-new-1',
        branchName: 'Clifton Kitchen',
        branchKey: 'clifton-kitchen',
        city: 'Bristol',
        cityKey: 'bristol',
        county: 'Bristol',
        servesOnline: true,
        postcodeSector: 'BS8',
        streetAddress: '4 Park St',
        areaLocality: null,
        latitude: null,
        longitude: null,
        contactPersonName: 'Alice',
        contactPersonPhone: '+44-117-496-0099',
        contactPersonEmail: null,
        supportsDineIn: false,
        supportsTakeaway: true,
        supportsPlatformDelivery: true,
        dropPointConfig: null,
        brandType: 'HOME_KITCHEN' as const,
        ownerStaffId: 'staff-owner-1',
        ownerName: 'Alice',
        ownerEmail: 'alice@bakes.local',
        ownerPasswordHash: 'salt:hash',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
        brandId: 'brand-new-1',
      },
    };

    await regHandler.execute(regEvent);
    await regHandler.execute(regEvent);
    expect(sqlWrites).toBe(3);

    const statusHandler = new BrandStatusUpdatedByAdminEventHandler(uow);
    const statusEvent = {
      eventId: 'evt-brand-status-1',
      aggregateId: 'brand-new-1',
      aggregateType: 'BrandAggregate',
      eventType: 'BrandStatusUpdatedByAdmin',
      version: 2,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-new-1',
        isActive: false,
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
        brandId: 'brand-new-1',
      },
    };

    await statusHandler.execute(statusEvent);
    await statusHandler.execute(statusEvent);
    expect(sqlWrites).toBe(4);
  });
  it('projects BranchCreated, BranchStatusUpdated (with cache), BranchSettingsUpdated, and TakeawayWhitelistReviewed once', async () => {
    const claimed = new Set<string>();
    let sqlWrites = 0;
    let cachedEntries = 0;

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
        if (compiled.text.includes('"BrandBranch"')) {
          return {
            approvedTakeawayUserIds: [],
          };
        }
        return null;
      },
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const fakeStatusCache = {
      setStatus: async () => {
        cachedEntries += 1;
      },
    } as unknown as BranchStatusCache;

    const createdHandler = new BranchCreatedEventHandler(uow, new InMemoryEventBus());
    const createdEvent = {
      eventId: 'evt-br-created-1',
      aggregateId: 'br-1',
      aggregateType: 'BranchAggregate',
      eventType: 'BranchCreated',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        brandName: 'Pizza Hut UK',
        countryCode: 'GB',
        currencyCode: 'GBP',
        branchId: 'br-1',
        branchName: 'Leeds Central',
        branchKey: 'leeds-central',
        city: 'Leeds',
        cityKey: 'leeds',
        county: null,
        servesOnline: true,
        brandType: 'SINGLE_BRANCH' as const,
        postcodeSector: 'LS1',
        streetAddress: '10 Briggate',
        areaLocality: null,
        latitude: null,
        longitude: null,
        contactPersonName: 'Tom',
        contactPersonPhone: '+44-113-496-0001',
        contactPersonEmail: null,
        supportsDineIn: true,
        supportsTakeaway: true,
        supportsPlatformDelivery: true,
        catalogSelectionMode: 'OPT_OUT_DEFAULT' as const,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await createdHandler.execute(createdEvent);
    await createdHandler.execute(createdEvent);
    expect(sqlWrites).toBe(1);

    const statusHandler = new BranchStatusUpdatedEventHandler(uow, fakeStatusCache);
    const statusEvent = {
      eventId: 'evt-br-status-1',
      aggregateId: 'br-1',
      aggregateType: 'BranchAggregate',
      eventType: 'BranchStatusUpdated',
      version: 2,
      occurredAt: new Date(),
      payload: {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: 'br-1',
        operationalStatus: 'BUSY_PAUSED' as const,
        statusLockedUntil: new Date(Date.now() + 3600_000).toISOString(),
        statusReason: 'Busy rush',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await statusHandler.execute(statusEvent);
    await statusHandler.execute(statusEvent);
    expect(sqlWrites).toBe(2);
    expect(cachedEntries).toBe(1);

    const settingsHandler = new BranchSettingsUpdatedEventHandler(uow);
    const settingsEvent = {
      eventId: 'evt-br-settings-1',
      aggregateId: 'br-1',
      aggregateType: 'BranchAggregate',
      eventType: 'BranchSettingsUpdated',
      version: 3,
      occurredAt: new Date(),
      payload: {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: 'br-1',
        servesOnline: false,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await settingsHandler.execute(settingsEvent);
    await settingsHandler.execute(settingsEvent);
    expect(sqlWrites).toBe(3);

    const whitelistHandler = new TakeawayWhitelistReviewedEventHandler(uow);
    const whitelistEvent = {
      eventId: 'evt-br-wl-1',
      aggregateId: 'br-1',
      aggregateType: 'BranchAggregate',
      eventType: 'TakeawayWhitelistReviewed',
      version: 4,
      occurredAt: new Date(),
      payload: {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: 'br-1',
        customerUserId: SEED_IDS.CUSTOMER_ALICE,
        decision: 'APPROVED' as const,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await whitelistHandler.execute(whitelistEvent);
    await whitelistHandler.execute(whitelistEvent);
    expect(sqlWrites).toBe(4);
  });

  it('completes BrandOnboardingSaga once all 3 module onboarding step rows are recorded', async () => {
    const claimed = new Set<string>();
    const stepsByConsumer = new Map<string, Set<string>>();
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
      execute: async (compiled) => {
        if (compiled.text.startsWith('INSERT') && compiled.text.includes('"ProcessedEvent"')) {
          const stepId = String(compiled.params?.[0] ?? '');
          const consumer = String(compiled.params?.[1] ?? '');
          const set = stepsByConsumer.get(consumer) ?? new Set<string>();
          set.add(stepId);
          stepsByConsumer.set(consumer, set);
        }
        return 1;
      },
      queryMany: async (compiled) => {
        if (compiled.text.startsWith('SELECT') && compiled.text.includes('"ProcessedEvent"')) {
          const consumer = String(compiled.params?.[0] ?? '');
          return Array.from(stepsByConsumer.get(consumer) ?? []).map((eventId) => ({
            eventId,
          }));
        }
        return [];
      },
    });

    const sagaState = {
      id: 'saga-brand-1',
      sagaType: 'BrandOnboardingCoordinationSaga',
      correlationId: 'brand-1',
      currentStep: 'AWAITING_MODULE_ONBOARDING',
      status: 'RUNNING' as const,
      statePayload: {
        brandId: 'brand-1',
        branchId: 'branch-1',
        ownerStaffId: 'staff-1',
        iamCompleted: false,
        catalogCompleted: false,
        billingCompleted: false,
      },
      lastError: null,
      rowVersion: 1,
    };

    const transitions: string[] = [];
    const fakeSagaRepo = {
      findOrCreate: async () => sagaState,
      advanceStep: async (
        _id: string,
        _ver: number,
        nextStep: string,
        status: 'RUNNING' | 'COMPLETED',
        nextPayload: typeof sagaState.statePayload,
      ) => {
        sagaState.currentStep = nextStep;
        sagaState.statePayload = nextPayload;
        transitions.push(`${nextStep}:${status}`);
        return true;
      },
    } as unknown as PgSagaRepository;

    const saga = new BrandOnboardingSaga(uow, new InMemoryEventBus(), fakeSagaRepo);
    await saga.onIamBrandOnboardingCompleted({
      eventId: 'evt-iam-ok',
      aggregateId: 'brand-1',
      aggregateType: 'IamOnboarding',
      eventType: 'IamBrandOnboardingCompleted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-1',
        branchId: 'branch-1',
        ownerStaffId: 'staff-1',
        ownerRoleId: 'role-1',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    });
    await saga.onCatalogBrandOnboardingCompleted({
      eventId: 'evt-cat-ok',
      aggregateId: 'brand-1',
      aggregateType: 'CatalogOnboarding',
      eventType: 'CatalogBrandOnboardingCompleted',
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
    await saga.onBillingBrandOnboardingCompleted({
      eventId: 'evt-bill-ok',
      aggregateId: 'brand-1',
      aggregateType: 'BillingOnboarding',
      eventType: 'BillingBrandOnboardingCompleted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-1',
        subscriptionId: 'sub-1',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    });

    expect(transitions).toEqual([
      'PARTIAL_ONBOARDING_DONE:RUNNING',
      'PARTIAL_ONBOARDING_DONE:RUNNING',
      'COMPLETED:COMPLETED',
    ]);
  });
});
