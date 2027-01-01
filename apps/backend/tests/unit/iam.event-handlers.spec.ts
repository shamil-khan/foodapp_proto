import { describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { BrandCompensationEventHandler } from '@/iam/application/events/brand-compensation-event-handler';
import { BrandOnboardingEventHandler } from '@/iam/application/events/brand-onboarding-event-handler';
import { CustomerAddressDeletedEventHandler } from '@/iam/application/events/customer-address-deleted-event-handler';
import { CustomerAddressSavedEventHandler } from '@/iam/application/events/customer-address-saved-event-handler';
import { CustomerFavoriteToggledEventHandler } from '@/iam/application/events/customer-favorite-toggled-event-handler';
import { CustomerSearchSavedEventHandler } from '@/iam/application/events/customer-search-saved-event-handler';
import { PosStaffProvisionedEventHandler } from '@/iam/application/events/pos-staff-provisioned-event-handler';
import { PosTerminalPairedEventHandler } from '@/iam/application/events/pos-terminal-paired-event-handler';
import { PosTerminalRevokedEventHandler } from '@/iam/application/events/pos-terminal-revoked-event-handler';
import { PosTerminalUnpairedEventHandler } from '@/iam/application/events/pos-terminal-unpaired-event-handler';
import { StaffOffboardedEventHandler } from '@/iam/application/events/staff-offboarded-event-handler';
import { StaffPinConfiguredEventHandler } from '@/iam/application/events/staff-pin-configured-event-handler';
import { StaffReinstatedEventHandler } from '@/iam/application/events/staff-reinstated-event-handler';
import { StaffRoleCreatedEventHandler } from '@/iam/application/events/staff-role-created-event-handler';
import { StaffSuspendedEventHandler } from '@/iam/application/events/staff-suspended-event-handler';
import { TerminalRequestSubmittedEventHandler } from '@/iam/application/events/terminal-request-submitted-event-handler';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('iam.event-handlers — Idempotent IAM Projections & Brand Onboarding EventHandlers', () => {
  it('claims consumerScopedEventId once and skips duplicate StaffRoleCreated, PosTerminalPaired, and CustomerFavoriteToggled deliveries', async () => {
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

    const roleHandler = new StaffRoleCreatedEventHandler(uow);
    const roleEvent = {
      eventId: 'evt-iam-role-1',
      aggregateId: 'role-new-1',
      aggregateType: 'StaffRoleAggregate',
      eventType: 'StaffRoleCreated',
      version: 1,
      occurredAt: new Date(),
      payload: {
        roleId: 'role-new-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'FLOOR_LEAD',
        description: 'Shift floor lead',
        permissions: [
          'orders:order:read' as const,
          'orders:order:place' as const,
        ],
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await roleHandler.execute(roleEvent);
    await roleHandler.execute(roleEvent);
    expect(sqlWrites).toBe(3);

    const deviceHandler = new PosTerminalPairedEventHandler(uow);
    const deviceEvent = {
      eventId: 'evt-iam-dev-1',
      aggregateId: 'dev-new-1',
      aggregateType: 'PosDeviceAggregate',
      eventType: 'PosTerminalPaired',
      version: 1,
      occurredAt: new Date(),
      payload: {
        deviceId: 'dev-new-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        deviceCode: 'TRM-8821A',
        stationNumber: '0003',
        terminalLabel: 'Counter 3',
        terminalMode: 'POS' as const,
        tokenHash: 'hash-abc',
        pairedByStaffId: SEED_IDS.TOM_STAFF,
        isRebind: false,
        hardwareId: 'hw-test-0003',
        hardwarePlatform: 'WEB',
        deviceModel: 'Vitest Virtual Terminal',
        pairedIpAddress: '127.0.0.1',
        assetTag: 'ASSET-0003',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await deviceHandler.execute(deviceEvent);
    await deviceHandler.execute(deviceEvent);
    expect(sqlWrites).toBe(4);

    const favHandler = new CustomerFavoriteToggledEventHandler(uow);
    const favEvent = {
      eventId: 'evt-iam-fav-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'CustomerPreferencesAggregate',
      eventType: 'CustomerFavoriteToggled',
      version: 1,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        targetType: 'BRAND' as const,
        targetId: SEED_IDS.PIZZA_HUT_BRAND,
        titleSnapshot: 'Pizza Hut UK',
        subtitleSnapshot: null,
        imageUrlSnapshot: null,
        brandHandle: 'pizza-hut',
        branchId: null,
        cityKey: null,
        branchKey: null,
        removeIfExists: true,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    };

    await favHandler.execute(favEvent);
    await favHandler.execute(favEvent);
    expect(sqlWrites).toBe(5);
  });

  it('clears Redis PIN lockout counter when StaffPinConfiguredEventHandler projects a PIN update', async () => {
    const deletedKeys: string[] = [];
    const uow = createFakeUnitOfWork({
      queryOne: async () => ({
        eventId: 'claim-pin-1',
      }),
    });

    const fakeRedis = {
      isOpen: true,
      connect: async () => {},
      del: async (key: string) => {
        deletedKeys.push(key);
        return 1;
      },
    };

    const handler = new StaffPinConfiguredEventHandler(uow, fakeRedis as never);
    await handler.execute({
      eventId: 'evt-pin-1',
      aggregateId: SEED_IDS.TOM_STAFF,
      aggregateType: 'StaffMemberAggregate',
      eventType: 'StaffPinConfigured',
      version: 2,
      occurredAt: new Date(),
      payload: {
        staffId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        staffCode: '101',
        pinHash: 'scrypt$salt$hash',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    });

    expect(deletedKeys).toEqual([
      `pos:pin:attempts:${SEED_IDS.PIZZA_HUT_BRAND}:101`,
    ]);
  });

  it('emits IamBrandOnboardingCompleted or BrandOnboardingStepFailed and executes purge on compensation', async () => {
    const bus = new InMemoryEventBus();
    const emitted: string[] = [];
    bus.subscribe('IamBrandOnboardingCompleted', async () => {
      emitted.push('IamBrandOnboardingCompleted');
    });
    bus.subscribe('BrandOnboardingStepFailed', async () => {
      emitted.push('BrandOnboardingStepFailed');
    });

    let shouldFail = false;
    let purged = false;
    const fakeAdapter = {
      createRolesAndOwner: async () => {
        if (shouldFail) throw new Error('Simulated DB error');
        return 'role-owner-1';
      },
      deleteRolesAndOwner: async () => {
        purged = true;
      },
    };

    const regHandler = new BrandOnboardingEventHandler(fakeAdapter as never, bus);
    const compHandler = new BrandCompensationEventHandler(fakeAdapter as never);

    const regEvent = {
      eventId: 'evt-onboard-1',
      aggregateId: 'brand-new-1',
      aggregateType: 'BrandAggregate',
      eventType: 'BrandOnboarded',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-new-1',
        branchId: 'branch-new-1',
        brandType: 'SINGLE_BRANCH' as const,
        enableCustomerDiscounts: false,
        ownerStaffId: 'staff-new-1',
        ownerName: 'Owner',
        ownerEmail: 'owner@test.local',
        ownerPasswordHash: 'hash',
      },
      metadata: {
        actorId: 'sys',
        brandId: 'brand-new-1',
      },
    };

    await regHandler.execute(regEvent);
    shouldFail = true;
    await regHandler.execute(regEvent);

    await compHandler.execute({
      eventId: 'evt-comp-1',
      aggregateId: 'brand-new-1',
      aggregateType: 'BrandOnboardingSaga',
      eventType: 'BrandOnboardingCompensationRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        brandId: 'brand-new-1',
        ownerStaffId: 'staff-new-1',
      },
      metadata: {
        actorId: 'sys',
        brandId: 'brand-new-1',
      },
    });

    expect(emitted).toEqual([
      'IamBrandOnboardingCompleted',
      'BrandOnboardingStepFailed',
    ]);
    expect(purged).toBe(true);
  });

  it('projects StaffSuspended and StaffReinstated idempotently and invalidates branch permission caches', async () => {
    const claimed = new Set<string>();
    const invalidated: string[] = [];
    const executedSql: string[] = [];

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
      queryMany: async () => [
        {
          branchId: SEED_IDS.CLIFTON_BRANCH,
        },
        {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
        },
      ],
      execute: async (compiled) => {
        executedSql.push(compiled.text);
        return 1;
      },
    });

    const fakeCache = {
      invalidateStaffBranch: async (staffId: string, branchId: string) => {
        invalidated.push(`${staffId}:${branchId}`);
      },
    };

    const suspendHandler = new StaffSuspendedEventHandler(uow, fakeCache as never);
    const suspendEvent = {
      eventId: 'evt-susp-1',
      aggregateId: SEED_IDS.MAX_STAFF,
      aggregateType: 'StaffMemberAggregate',
      eventType: 'StaffSuspended',
      version: 2,
      occurredAt: new Date(),
      payload: {
        staffId: SEED_IDS.MAX_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        suspendedByActorId: SEED_IDS.TOM_STAFF,
        suspensionReason: 'Extended leave of absence',
        suspendedAt: new Date().toISOString(),
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await suspendHandler.execute(suspendEvent);
    await suspendHandler.execute(suspendEvent);

    const reinstateHandler = new StaffReinstatedEventHandler(uow, fakeCache as never);
    const reinstateEvent = {
      eventId: 'evt-reinstate-1',
      aggregateId: SEED_IDS.MAX_STAFF,
      aggregateType: 'StaffMemberAggregate',
      eventType: 'StaffReinstated',
      version: 3,
      occurredAt: new Date(),
      payload: {
        staffId: SEED_IDS.MAX_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        reinstatedByActorId: SEED_IDS.TOM_STAFF,
        auditReason: 'Returned to duty',
        reinstatedAt: new Date().toISOString(),
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await reinstateHandler.execute(reinstateEvent);
    await reinstateHandler.execute(reinstateEvent);

    const softDeleteHandler = new StaffOffboardedEventHandler(uow, fakeCache as never);
    await softDeleteHandler.execute({
      eventId: 'evt-del-1',
      aggregateId: SEED_IDS.MAX_STAFF,
      aggregateType: 'StaffMemberAggregate',
      eventType: 'StaffOffboarded',
      version: 4,
      occurredAt: new Date(),
      payload: {
        staffId: SEED_IDS.MAX_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        offboardedByActorId: SEED_IDS.TOM_STAFF,
        offboardedAt: new Date().toISOString(),
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    });

    expect(
      executedSql.some(
        (q) =>
          q.includes('"BrandStaff"') &&
          q.includes('"suspendedAt"') &&
          q.includes('"suspensionReason"'),
      ),
    ).toBe(true);
    expect(executedSql.some((q) => q.includes('"BrandStaff"') && q.includes('"deletedAt"'))).toBe(
      true,
    );
    expect(invalidated).toHaveLength(6);

    // Additional IAM event handlers: PosStaffProvisioned, PosTerminalRevoked, PosTerminalUnpaired, TerminalRequestSubmitted, CustomerAddress/Search
    const provHandler = new PosStaffProvisionedEventHandler(uow);
    await provHandler.execute({
      eventId: 'evt-prov-cov-1',
      aggregateId: 'staff-new-cov',
      aggregateType: 'StaffMemberAggregate',
      eventType: 'PosStaffProvisioned',
      version: 1,
      occurredAt: new Date(),
      payload: {
        staffId: 'staff-new-cov',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'New Staff',
        preferredName: null,
        username: 'new.staff',
        email: 'new@pizza-hut.com',
        primaryPhone: null,
        secondaryPhone: null,
        whatsappNumber: null,
        passwordHash: 'salt:hash',
        staffCode: '188',
        pinHash: 'scrypt$s$h',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        roleId: 'role-1',
        primaryAddress: null,
        secondaryAddress: null,
        avatarUrl: null,
        idProofs: [],
        designation: 'Cashier',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    });

    await new PosTerminalRevokedEventHandler(uow).execute({
      eventId: 'evt-dev-rev-cov-1',
      aggregateId: 'dev-1',
      aggregateType: 'PosDeviceAggregate',
      eventType: 'PosTerminalRevoked',
      version: 2,
      occurredAt: new Date(),
      payload: {
        deviceId: 'dev-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        revokedByStaffId: SEED_IDS.TOM_STAFF,
        revokedAt: new Date().toISOString(),
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });

    await new PosTerminalUnpairedEventHandler(uow).execute({
      eventId: 'evt-dev-unpair-cov-1',
      aggregateId: 'dev-1',
      aggregateType: 'PosDeviceAggregate',
      eventType: 'PosTerminalUnpaired',
      version: 3,
      occurredAt: new Date(),
      payload: {
        deviceId: 'dev-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        unpairedByStaffId: SEED_IDS.TOM_STAFF,
        unpairedAt: new Date().toISOString(),
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });

    await new TerminalRequestSubmittedEventHandler(uow).execute({
      eventId: 'evt-dev-req-cov-1',
      aggregateId: 'req-1',
      aggregateType: 'DeviceProvisioningAggregate',
      eventType: 'TerminalRequestSubmitted',
      version: 1,
      occurredAt: new Date(),
      payload: {
        requestId: 'req-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        requestedByStaffId: SEED_IDS.TOM_STAFF,
        quantity: 2,
        terminalMode: 'POS',
        hardwareNotes: null,
        shippingAddress: '42 Whiteladies Rd',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });

    await new CustomerAddressSavedEventHandler(uow).execute({
      eventId: 'evt-addr-save-cov-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'CustomerPreferencesAggregate',
      eventType: 'CustomerAddressSaved',
      version: 1,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        addressId: 'addr-1',
        label: 'Home',
        recipientName: 'Alice',
        city: 'Bristol',
        county: null,
        postcodeSector: 'BS8',
        streetAddress: '12 Clifton Rd',
        isDefault: true,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    });

    await new CustomerAddressDeletedEventHandler(uow).execute({
      eventId: 'evt-addr-del-cov-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'CustomerPreferencesAggregate',
      eventType: 'CustomerAddressDeleted',
      version: 2,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        addressId: 'addr-1',
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    });

    await new CustomerSearchSavedEventHandler(uow).execute({
      eventId: 'evt-search-save-cov-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'CustomerPreferencesAggregate',
      eventType: 'CustomerSearchSaved',
      version: 3,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        searchType: 'DISH',
        queryText: 'Margherita',
        city: 'Bristol',
        county: null,
        postcodeSector: null,
        tag: null,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    });
  });
});
