import { BRAND_OWNER_PERMISSIONS } from '@foodapp/db';
import { describe, expect, it } from 'vitest';
import { MerchantLoyaltyOffsetAppliedEventHandler } from '@/billing/application/events/merchant-loyalty-offset-applied-event-handler';
import { OrderSettlementFinancialsRequestedEventHandler } from '@/billing/application/events/order-settlement-financials-requested-event-handler';
import { RecordOrderFinancialsCommandHandler } from '@/billing/application/settlement/record-order-financials-command-handler';
import { StandardVatStrategy } from '@/billing/domain/vat-strategy';
import { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import { CreateBrandBranchCommandHandler } from '@/brand/application/branches/create-brand-branch-command-handler';
import { UpdateBranchOperationalStatusCommandHandler } from '@/brand/application/branches/update-branch-operational-status-command-handler';
import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import { getAllowedOrigins } from '@/config/cors';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy } from '@/core/application/authorization';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { PgDomainEventCommitter } from '@/core/infrastructure/pg-domain-event-committer';
import { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { ReadRepository } from '@/core/infrastructure/read-repository';
import { GetCurrentActorQueryHandler } from '@/iam/application/auth/get-current-actor-query-handler';
import { AssignStaffBranchAccessCommandHandler } from '@/iam/application/staff-roles/assign-staff-branch-access-command-handler';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';

const allowAllEntitlements = {
  getBrandEntitlements: async (brandId: string) => ({
    brandId,
    brandType: 'MULTI_BRANCH' as const,
    activeModules: [
      'ORDERS_ONLINE',
      'ORDERS_DINE_IN',
      'CATALOG',
      'BRAND_CORE',
      'TEAM_POS',
      'LEDGER',
      'MULTI_BRANCH',
    ] as const,
    eligiblePermissions: BRAND_OWNER_PERMISSIONS,
    maxBranches: null,
    planCode: 'GB_MULTI_STANDARD',
  }),
};

import { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { buildCustomerContext, buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';

describe('iam-brand-billing.coverage — Direct Permission Rules, Branch Creation & Offset Handler', () => {
  it('exercises AssignStaffBranchAccessCommandHandler with directRules (ALLOW/DENY/windows) and existing assignment update', async () => {
    const targetStaffId = 'c0000000-0000-4000-8000-000000000099';
    const staff = StaffMemberAggregate.empty(targetStaffId);
    staff.restoreFromMemento({
      aggregateId: targetStaffId,
      aggregateType: 'StaffMemberAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: targetStaffId,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'Target Cashier',
        preferredName: null,
        username: 'cashier1',
        email: null,
        primaryPhone: null,
        secondaryPhone: null,
        whatsappNumber: null,
        staffCode: '102',
        pinHash: null,
        primaryRoleId: 'role-1',
        primaryAddress: null,
        secondaryAddress: null,
        avatarUrl: null,
        idProofs: [],
        designation: null,
        isSuspended: false,
        isOffboarded: false,
      },
    });

    let committedStaff: StaffMemberAggregate | null = null;
    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => staff as never,
    };

    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        committedStaff = agg as unknown as StaffMemberAggregate;
      },
    };

    const fakeLookup = {
      loadStaffMemberBaseline: async () => undefined,
      findStaffPrimaryRoleName: async () => 'CASHIER',
      loadPermissionRiskPolicies: async () => new Map(),
      validateBranchAndRoleInBrand: async () => ({
        branchExists: true,
        roleExists: true,
        roleName: 'CASHIER',
        rolePermissions: [
          'orders:order:read',
          'orders:order:place',
        ],
      }),
    };

    const req = buildPosStaffContext({
      permissions: [
        'staff:member:update',
        'orders:order:read',
        'orders:order:place',
        'orders:discount:apply',
        'orders:refund:create',
      ],
    });

    const handler = new AssignStaffBranchAccessCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      fakeLookup as never,
      allowAllEntitlements,
      new AuthorizationPolicy(req),
      req,
    );

    const res = await handler.execute({
      staffId: targetStaffId,
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-1',
      isPrimary: true,
      directPermissions: [
        'orders:discount:apply',
      ],
      directRules: [
        {
          permission: 'orders:refund:create',
          effect: 'DENY',
          reason: 'Restricted refund right',
          validFrom: '2026-11-01T00:00:00.000Z',
          expiresAt: '2026-12-31T00:00:00.000Z',
        },
      ],
    });

    expect(res.ok).toBe(true);
    expect(committedStaff).not.toBeNull();
  });

  it('exercises CreateBrandBranchCommandHandler & UpdateBranchOperationalStatusCommandHandler cooldown and caching', async () => {
    let committedCreatedBranch: unknown = null;
    const lockedBranch = BranchAggregate.empty(SEED_IDS.EDGBASTON_BRANCH);
    lockedBranch.restoreFromMemento({
      aggregateId: SEED_IDS.EDGBASTON_BRANCH,
      aggregateType: 'BranchAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: SEED_IDS.EDGBASTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'Edgbaston',
        branchKey: 'edgbaston',
        city: 'Birmingham',
        cityKey: 'birmingham',
        county: null,
        servesOnline: true,
        brandType: 'SINGLE_BRANCH',
        postcodeSector: 'B15',
        streetAddress: '10 Hagley Rd',
        areaLocality: null,
        latitude: null,
        longitude: null,
        contactPersonName: 'Tom',
        contactPersonPhone: '+44-121-496-0001',
        contactPersonEmail: null,
        operationalStatus: 'BUSY_PAUSED',
        statusLockedUntil: new Date(Date.now() + 30 * 60_000).toISOString(),
        statusReason: 'Oven maintenance',
        supportsDineIn: true,
        supportsTakeaway: true,
        supportsPlatformDelivery: true,
        homePickupPrivacyMode: 'ORDER_ACCEPTANCE',
        dropPointConfig: null,
        catalogSelectionMode: 'OPT_OUT_DEFAULT',
        approvedTakeawayUserIds: [],
      },
    });

    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => lockedBranch as never,
    };

    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        committedCreatedBranch = agg;
      },
    };

    const fakeBrandLookup = {
      isBranchSlugTaken: async () => false,
      findBrandById: async () => ({
        id: SEED_IDS.PIZZA_HUT_BRAND,
        brandType: 'MULTI_BRANCH',
        name: 'Pizza Hut UK',
        countryCode: 'GB',
        currencyCode: 'GBP',
      }),
      loadBranchBaseline: async () => undefined,
    };

    const req = buildPosStaffContext({
      branchId: SEED_IDS.EDGBASTON_BRANCH,
      permissions: [
        'brand:branch:create',
        'brand:branch:update',
      ],
    });

    const createHandler = new CreateBrandBranchCommandHandler(
      fakeCommitter,
      fakeBrandLookup as never,
      new AuthorizationPolicy(req),
      req,
    );

    const created = await createHandler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      name: 'Leeds Central',
      city: 'Leeds',
      brandType: 'SINGLE_BRANCH',
      postcodeSector: 'LS1',
      streetAddress: '10 Briggate, Leeds LS1 6HD',
      contactPersonName: 'Tom',
      contactPersonPhone: '+44-113-496-0001',
    });

    expect(created.ok).toBe(true);
    expect(committedCreatedBranch).not.toBeNull();

    const statusHandler = new UpdateBranchOperationalStatusCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      new AuthorizationPolicy(req),
      req,
    );

    const blocked = await statusHandler.execute({
      branchId: SEED_IDS.EDGBASTON_BRANCH,
      operationalStatus: 'OPEN',
    });

    expect(blocked.ok).toBe(false);
  });

  it('exercises MerchantLoyaltyOffsetAppliedEventHandler & OrderSettlementFinancialsRequestedEventHandler post-commit publishing', async () => {
    let updatedSettlement = false;
    const fakeUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          return {
            eventId: 'evt-off-1',
          };
        }
        return {
          id: 'settle-1',
          grossOnlinePayable: '100.00',
          cashCommissionReceivable: '20.00',
        };
      },
      execute: async () => {
        updatedSettlement = true;
        return 1;
      },
    });

    const offsetHandler = new MerchantLoyaltyOffsetAppliedEventHandler(fakeUow);
    await offsetHandler.execute({
      eventId: 'evt-off-1',
      aggregateId: 'settle-1',
      aggregateType: 'MerchantSettlement',
      eventType: 'MerchantLoyaltyOffsetApplied',
      version: 1,
      occurredAt: new Date(),
      payload: {
        settlementId: 'settle-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        offset: '5.00',
        markPaidReference: 'FPS-999',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });

    expect(updatedSettlement).toBe(true);

    const timeline: string[] = [];
    const postCommitBus = new InMemoryEventBus();
    postCommitBus.subscribe('BillingSettlementRecorded', async () => {
      timeline.push('EVENT_PUBLISHED');
    });

    const basePostCommitUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          return {
            eventId: 'evt-post-1',
          };
        }
        if (compiled.text.includes('"Brand"')) {
          return {
            platformFeeRate: '15.00',
          };
        }
        return null;
      },
      execute: async () => {
        timeline.push('TX_WRITE');
        return 1;
      },
    });

    const postCommitUow = Object.assign({}, basePostCommitUow, {
      transaction: async <T>(
        work: Parameters<typeof basePostCommitUow.transaction<T>>[0],
      ): Promise<T> => {
        timeline.push('TX_BEGIN');
        const out = await basePostCommitUow.transaction(work);
        timeline.push('TX_COMMIT');
        return out;
      },
    });

    const eventStore = new PgEventStore(postCommitUow);
    const committer = new PgDomainEventCommitter(postCommitUow, eventStore, postCommitBus);
    const cmdHandler = new RecordOrderFinancialsCommandHandler(
      eventStore,
      committer,
      new BillingLookupAdapter(new ReadRepository(postCommitUow)),
    );

    const financialsHandler = new OrderSettlementFinancialsRequestedEventHandler(
      postCommitUow,
      cmdHandler,
    );

    await financialsHandler.execute({
      eventId: 'evt-post-1',
      aggregateId: 'ord-1',
      aggregateType: 'Order',
      eventType: 'OrderSettlementFinancialsRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: '20.00',
        vat: '4.00',
        deliveryFee: '0.00',
        loyaltyDiscount: '0.00',
        allowLoyaltyEarn: true,
      },
      metadata: {
        actorId: 'sys',
      },
    });

    expect(timeline.indexOf('EVENT_PUBLISHED')).toBeGreaterThan(timeline.indexOf('TX_COMMIT'));
  });

  it('exercises RolePermissionCache, BranchStatusCache, GetCurrentActorQueryHandler, StandardVatStrategy & getAllowedOrigins', async () => {
    const kv = new Map<string, string>();
    const fakeRedis = {
      isOpen: true,
      connect: async () => {},
      get: async (k: string) => kv.get(k) ?? null,
      set: async (k: string, v: string) => {
        kv.set(k, v);
        return 'OK';
      },
      del: async (k: string) => {
        kv.delete(k);
        return 1;
      },
    };

    const fakeReadRepo = {
      exists: async () => true,
      findOne: async () => ({
        staffRoleId: 'role-1',
      }),
      findMany: async (compiled: { text: string }) =>
        compiled.text.includes('"StaffRolePermission"')
          ? [
              {
                permission: 'orders:order:read',
              },
              {
                permission: 'orders:order:place',
              },
            ]
          : [
              {
                permission: 'orders:order:place',
                effect: 'DENY',
                validFrom: null,
                expiresAt: null,
              },
            ],
    } as unknown as ReadRepository;

    const roleCache = new RolePermissionCache(fakeReadRepo, fakeRedis as never);
    expect(
      await roleCache.getEffectivePermissionsForStaffBranch(
        SEED_IDS.TOM_STAFF,
        SEED_IDS.CLIFTON_BRANCH,
      ),
    ).toEqual([
      'orders:order:read',
    ]);

    await roleCache.invalidateRole('role-1');
    await roleCache.invalidateStaffBranch(SEED_IDS.TOM_STAFF, SEED_IDS.CLIFTON_BRANCH);

    const statusCache = new BranchStatusCache(fakeRedis as never);
    await statusCache.setStatus({
      branchId: SEED_IDS.CLIFTON_BRANCH,
      operationalStatus: 'OPEN',
      statusLockedUntil: null,
      statusReason: null,
    });

    expect((await statusCache.getStatus(SEED_IDS.CLIFTON_BRANCH))?.operationalStatus).toBe('OPEN');
    await statusCache.invalidate(SEED_IDS.CLIFTON_BRANCH);

    const actorHandler = new GetCurrentActorQueryHandler(
      {
        findOne: async () => ({
          id: SEED_IDS.CUSTOMER_ALICE,
          name: 'Alice',
          email: 'alice@example.com',
          role: 'CUSTOMER',
        }),
      } as unknown as ReadRepository,
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE),
    );

    expect((await actorHandler.execute())?.email).toBe('alice@example.com');

    expect(
      new StandardVatStrategy()
        .calculateOrderVat([
          {
            lineId: 'l-1',
            netAmount: '10.00',
            vatRatePercent: '20.00',
          },
        ])
        .totalGross.toFixed(2),
    ).toBe('12.00');

    expect(getAllowedOrigins().length).toBeGreaterThan(0);
  });
});
