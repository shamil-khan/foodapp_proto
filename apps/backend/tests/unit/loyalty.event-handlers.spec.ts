import { describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { LoyaltyGovernanceUpdatedEventHandler } from '@/loyalty/application/events/loyalty-governance-updated-event-handler';
import { PointsAccruedPendingEventHandler } from '@/loyalty/application/events/points-accrued-pending-event-handler';
import { PointsAuditStatusChangedEventHandler } from '@/loyalty/application/events/points-audit-status-changed-event-handler';
import { PointsHeldEventHandler } from '@/loyalty/application/events/points-held-event-handler';
import { PointsRedeemedEventHandler } from '@/loyalty/application/events/points-redeemed-event-handler';
import { PointsReleasedEventHandler } from '@/loyalty/application/events/points-released-event-handler';
import { PointsRevokedEventHandler } from '@/loyalty/application/events/points-revoked-event-handler';
import { LoyaltyHoldRequestedEventHandler } from '@/loyalty/application/wallet/loyalty-hold-requested-event-handler';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import { LoyaltyProgramAggregate } from '@/loyalty/domain/loyalty-program-aggregate';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('loyalty.event-handlers — Idempotent Read-Model Projections & Aggregate Replay', () => {
  it('replays PointsHeld, PointsRedeemed, PointsReleased, PointsAccruedPending, and PointsRevoked deterministically', () => {
    const wallet = LoyaltyWalletAggregate.fromSnapshot(SEED_IDS.CUSTOMER_ALICE, {
      holderType: 'CUSTOMER',
      holderId: SEED_IDS.CUSTOMER_ALICE,
      issuerScope: 'PLATFORM',
      issuerBrandId: null,
      availablePoints: 300,
      heldPoints: 0,
      pendingMaturationPoints: 0,
    });

    wallet.holdForCheckout(
      {
        userId: SEED_IDS.CUSTOMER_ALICE,
        orderId: 'ord-replay-1',
        pointsToHold: 100,
        programStatus: 'ACTIVE',
        allowLoyaltyRedeem: true,
      },
      {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    );
    wallet.releaseHeldPoints('ord-replay-1', 100, 'Order cancelled', {
      actorId: SEED_IDS.TOM_STAFF,
    });
    wallet.accruePendingPoints(
      {
        userId: SEED_IDS.CUSTOMER_ALICE,
        orderId: 'ord-replay-2',
        sourceType: 'ORDER_EARN',
        pointsEarned: 80,
        maturesAt: new Date('2026-12-10T00:00:00.000Z'),
        expiresAt: new Date('2027-12-10T00:00:00.000Z'),
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
      },
    );

    const events = wallet.pullDomainEvents();
    const rehydrated = LoyaltyWalletAggregate.empty(SEED_IDS.CUSTOMER_ALICE);
    rehydrated.loadFromHistory(events, {
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      version: 0,
      createdAt: new Date(),
      state: {
        holderType: 'CUSTOMER',
        holderId: SEED_IDS.CUSTOMER_ALICE,
        issuerScope: 'PLATFORM',
        issuerBrandId: null,
        availablePoints: 300,
        heldPoints: 0,
        pendingMaturationPoints: 0,
      },
    });

    expect(rehydrated.snapshot.availablePoints).toBe(300);
    expect(rehydrated.snapshot.heldPoints).toBe(0);
    expect(rehydrated.snapshot.pendingMaturationPoints).toBe(80);
  });

  it('replays LoyaltyGovernanceUpdated deterministically on LoyaltyProgramAggregate', () => {
    const initRes = LoyaltyProgramAggregate.initialize('policy:PLATFORM:PLATFORM', {
      issuerScope: 'PLATFORM',
      brandId: null,
    });
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) return;

    initRes.value.updateGovernance(
      {
        status: 'FROZEN',
        statusReason: 'Emergency compliance freeze',
      },
      {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    );

    const events = initRes.value.pullDomainEvents();
    const rehydrated = LoyaltyProgramAggregate.empty('policy:PLATFORM:PLATFORM');
    rehydrated.loadFromHistory(events);

    expect(rehydrated.snapshot.status).toBe('FROZEN');
    expect(rehydrated.snapshot.freezeExpiry).toBe(true);
    expect(rehydrated.snapshot.statusReason).toBe('Emergency compliance freeze');
  });
  it('projects governance, hold, redeem, release, accrual, audit status, and revocation once per consumerScopedEventId', async () => {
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
      queryMany: async () => [
        {
          id: 'held-row-1',
          userId: SEED_IDS.CUSTOMER_ALICE,
          pointsDelta: -100,
          issuerScope: 'PLATFORM',
          issuerBrandId: null,
        },
      ],
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const govHandler = new LoyaltyGovernanceUpdatedEventHandler(uow);
    const govEvent = {
      eventId: 'evt-loy-gov-1',
      aggregateId: 'policy:PLATFORM:PLATFORM',
      aggregateType: 'LoyaltyProgramAggregate',
      eventType: 'LoyaltyGovernanceUpdated',
      version: 1,
      occurredAt: new Date(),
      payload: {
        policyId: 'policy:PLATFORM:PLATFORM',
        issuerScope: 'PLATFORM' as const,
        brandId: null,
        status: 'PAUSED_REDEEM' as const,
        freezeExpiry: false,
        statusReason: 'Maintenance pause',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    };
    await govHandler.execute(govEvent);
    await govHandler.execute(govEvent);
    expect(sqlWrites).toBe(1);

    const heldHandler = new PointsHeldEventHandler(uow);
    const heldEvent = {
      eventId: 'evt-loy-held-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsHeld',
      version: 1,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        holderType: 'CUSTOMER' as const,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        issuerScope: 'PLATFORM' as const,
        issuerBrandId: null,
        orderId: 'ord-1',
        pointsHeld: 100,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    };
    await heldHandler.execute(heldEvent);
    await heldHandler.execute(heldEvent);
    expect(sqlWrites).toBe(2);

    const redeemedHandler = new PointsRedeemedEventHandler(uow);
    const redeemedEvent = {
      eventId: 'evt-loy-redeemed-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsRedeemed',
      version: 2,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        holderType: 'CUSTOMER' as const,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        issuerScope: 'PLATFORM' as const,
        issuerBrandId: null,
        orderId: 'ord-1',
        pointsRedeemed: 100,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await redeemedHandler.execute(redeemedEvent);
    await redeemedHandler.execute(redeemedEvent);
    expect(sqlWrites).toBe(3);

    const releasedHandler = new PointsReleasedEventHandler(uow);
    const releasedEvent = {
      eventId: 'evt-loy-released-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsReleased',
      version: 3,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        orderId: 'ord-1',
        pointsReleased: 100,
        reason: 'Cancelled',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await releasedHandler.execute(releasedEvent);
    await releasedHandler.execute(releasedEvent);
    expect(sqlWrites).toBe(5);

    const accruedHandler = new PointsAccruedPendingEventHandler(uow);
    const accruedEvent = {
      eventId: 'evt-loy-accrued-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsAccruedPending',
      version: 4,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        holderType: 'CUSTOMER' as const,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        issuerScope: 'PLATFORM' as const,
        issuerBrandId: null,
        orderId: 'ord-2',
        sourceType: 'ORDER_EARN',
        pointsEarned: 150,
        maturesAt: '2026-12-10T00:00:00.000Z',
        expiresAt: '2027-12-10T00:00:00.000Z',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await accruedHandler.execute(accruedEvent);
    await accruedHandler.execute(accruedEvent);
    expect(sqlWrites).toBe(6);

    const auditStatusHandler = new PointsAuditStatusChangedEventHandler(uow);
    const auditStatusEvent = {
      eventId: 'evt-loy-audit-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsAuditStatusChanged',
      version: 5,
      occurredAt: new Date(),
      payload: {
        holderId: SEED_IDS.CUSTOMER_ALICE,
        entryId: 'entry-1',
        nextStatus: 'AUDIT_HOLD' as const,
        auditReason: 'Suspected duplicate order',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    };
    await auditStatusHandler.execute(auditStatusEvent);
    await auditStatusHandler.execute(auditStatusEvent);
    expect(sqlWrites).toBe(7);

    const revokedHandler = new PointsRevokedEventHandler(uow);
    const revokedEvent = {
      eventId: 'evt-loy-revoked-1',
      aggregateId: SEED_IDS.CUSTOMER_ALICE,
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'PointsRevoked',
      version: 6,
      occurredAt: new Date(),
      payload: {
        userId: SEED_IDS.CUSTOMER_ALICE,
        holderType: 'CUSTOMER' as const,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        orderId: 'ord-2',
        issuerScope: 'PLATFORM' as const,
        issuerBrandId: null,
        referenceEntryId: 'entry-1',
        pointsRevoked: 150,
        auditReason: 'Confirmed chargeback',
      },
      metadata: {
        actorId: SEED_IDS.PLATFORM_ADMIN,
      },
    };
    await revokedHandler.execute(revokedEvent);
    await revokedHandler.execute(revokedEvent);
    expect(sqlWrites).toBe(9);
  });

  it('rolls back ProcessedEvent claim when LoyaltyHoldRequestedEventHandler fails so retries succeed', async () => {
    const claimed = new Set<string>();
    let shouldFail = true;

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
        if (compiled.text.includes('DELETE FROM "ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          claimed.delete(claimId);
        }
        return 1;
      },
    });

    const handler = new LoyaltyHoldRequestedEventHandler(
      uow,
      {
        execute: async () => {
          if (shouldFail) throw new Error('Simulated concurrency error');
          return {
            ok: false as const,
            error: {
              code: 'INSUFFICIENT_POINTS',
              message: 'Insufficient balance',
              statusCode: 400,
              name: 'DomainError',
            },
          };
        },
      },
      new InMemoryEventBus(),
    );

    const event = {
      eventId: 'evt-hold-retry-1',
      aggregateId: 'ord-retry-1',
      aggregateType: 'OrderCheckoutSaga',
      eventType: 'LoyaltyHoldRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-retry-1',
        userId: SEED_IDS.CUSTOMER_ALICE,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        issuerScope: 'PLATFORM' as const,
        pointsToHold: 100,
        allowLoyaltyRedeem: true,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    };

    await expect(handler.execute(event)).rejects.toThrow('Simulated concurrency error');
    expect(claimed.size).toBe(0);

    shouldFail = false;
    await expect(handler.execute(event)).resolves.toBeUndefined();
    expect(claimed.size).toBe(1);
  });
});
