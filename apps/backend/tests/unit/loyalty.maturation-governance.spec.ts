import { describe, expect, it } from 'vitest';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy } from '@/core/application/authorization';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { AuditLoyaltyEntryCommandHandler } from '@/loyalty/application/governance/audit-loyalty-entry-command-handler';
import { UpdateLoyaltyGovernanceCommandHandler } from '@/loyalty/application/governance/update-loyalty-governance-command-handler';
import { GetCustomerLoyaltyQueryHandler } from '@/loyalty/application/wallet/get-customer-loyalty-query-handler';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import type { LoyaltyProgramAggregate } from '@/loyalty/domain/loyalty-program-aggregate';
import { resolveWalletStreamId } from '@/loyalty/infrastructure/loyalty-lookup-adapter';
import {
  buildCustomerContext,
  buildPlatformAdminContext,
  buildPosStaffContext,
  SEED_IDS,
} from '../helpers/test-fixtures';

describe('loyalty.maturation-governance — Maturation Window, Holds & Clawback Governance', () => {
  it('enforces pending maturation, checkout holds/releases, and post-spend clawback negative balances', () => {
    const wallet = LoyaltyWalletAggregate.fromSnapshot('wallet-gov-1', {
      holderType: 'CUSTOMER',
      holderId: SEED_IDS.CUSTOMER_ALICE,
      issuerScope: 'PLATFORM',
      issuerBrandId: null,
      availablePoints: 200,
      heldPoints: 0,
      pendingMaturationPoints: 0,
    });

    const pendingRes = wallet.accruePendingPoints(
      {
        orderId: 'ord-1',
        sourceType: 'ORDER_EARN',
        pointsEarned: 120,
        maturesAt: new Date('2026-12-07T00:00:00.000Z'),
        expiresAt: new Date('2027-12-07T00:00:00.000Z'),
      },
      {
        actorId: 'system',
      },
    );
    expect(pendingRes.ok).toBe(true);
    expect(wallet.snapshot.pendingMaturationPoints).toBe(120);
    expect(wallet.snapshot.availablePoints).toBe(200);

    const hold = wallet.holdForCheckout(
      {
        orderId: 'ord-2',
        pointsToHold: 150,
        programStatus: 'ACTIVE',
        allowLoyaltyRedeem: true,
      },
      {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    );
    expect(hold.ok).toBe(true);
    expect(wallet.snapshot.availablePoints).toBe(50);
    expect(wallet.snapshot.heldPoints).toBe(150);

    const commit = wallet.commitHeldPoints('ord-2', 150, {
      actorId: 'system',
    });
    expect(commit.ok).toBe(true);
    expect(wallet.snapshot.heldPoints).toBe(0);
    expect(wallet.snapshot.availablePoints).toBe(50);

    const revoke = wallet.revokePoints('entry-1', 100, 'Chargeback fraud clawback', {
      actorId: 'auditor-1',
    });
    expect(revoke.ok).toBe(true);
    expect(wallet.snapshot.availablePoints).toBe(-50);

    const blockedHold = wallet.holdForCheckout(
      {
        orderId: 'ord-3',
        pointsToHold: 10,
        programStatus: 'ACTIVE',
        allowLoyaltyRedeem: true,
      },
      {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    );
    expect(blockedHold.ok).toBe(false);
  });
});

describe('UpdateLoyaltyGovernanceCommandHandler — Merchant Tenant Isolation', () => {
  it('instantiates LoyaltyProgramAggregate via domain factory and commits via DomainEventCommitter', async () => {
    let savedProgram: LoyaltyProgramAggregate | null = null;
    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => null,
    };
    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        savedProgram = agg as unknown as LoyaltyProgramAggregate;
      },
    };
    const fakeLookup = {
      getProgramPolicy: async () => ({
        id: 'default-policy',
        issuerScope: 'MERCHANT' as const,
        brandId: SEED_IDS.ZARAS_BRAND,
        status: 'ACTIVE' as const,
        maturationDays: 14,
        expiryDays: 365,
        freezeExpiry: false,
      }),
    };

    const req = buildPosStaffContext({
      brandId: SEED_IDS.ZARAS_BRAND,
      branchId: SEED_IDS.ZARAS_BRANCH,
      permissions: [
        'catalog:policy:update',
      ],
    });
    const authz = new AuthorizationPolicy(req);
    const handler = new UpdateLoyaltyGovernanceCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      fakeLookup as never,
      authz,
      req,
    );

    const res = await handler.execute({
      issuerScope: 'MERCHANT',
      brandId: SEED_IDS.ZARAS_BRAND,
      status: 'PAUSED_REDEEM',
      statusReason: 'Seasonal maintenance',
    });

    expect(res.ok).toBe(true);
    expect(savedProgram).not.toBeNull();
    expect((savedProgram as unknown as LoyaltyProgramAggregate).snapshot.brandId).toBe(
      SEED_IDS.ZARAS_BRAND,
    );
    expect((savedProgram as unknown as LoyaltyProgramAggregate).snapshot.status).toBe(
      'PAUSED_REDEEM',
    );
  });
});

describe('GetCustomerLoyaltyQueryHandler — Merchant Scope Isolation', () => {
  it('filters recentEntries by issuerBrandId when querying MERCHANT scope', async () => {
    let capturedSql = '';
    const fakeReadRepo = {
      findMany: async (q: { text: string }) => {
        capturedSql = q.text;
        return [];
      },
    } as unknown as ReadRepository;

    const fakeLookup = {
      loadWalletState: async () => ({
        holderType: 'CUSTOMER' as const,
        holderId: SEED_IDS.CUSTOMER_ALICE,
        issuerScope: 'MERCHANT' as const,
        issuerBrandId: SEED_IDS.ZARAS_BRAND,
        availablePoints: 50,
        heldPoints: 0,
        pendingMaturationPoints: 0,
      }),
    };

    const authz = new AuthorizationPolicy(buildCustomerContext());

    const handler = new GetCustomerLoyaltyQueryHandler(fakeReadRepo, fakeLookup as never, authz);
    await handler.execute({
      userId: SEED_IDS.CUSTOMER_ALICE,
      issuerScope: 'MERCHANT',
      brandId: SEED_IDS.ZARAS_BRAND,
    });

    expect(capturedSql).toContain('"issuerBrandId" =');
  });
});

describe('AuditLoyaltyEntryCommandHandler — Stream ID Parity on Revocation', () => {
  it('rehydrates and commits PointsRevoked on the canonical wallet stream ID', async () => {
    let rehydratedStreamId = '';
    let committedStreamId = '';

    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async (streamId) => {
        rehydratedStreamId = streamId;
        return null;
      },
    };
    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        committedStreamId = agg.id;
      },
    };
    const fakeLookup = {
      findAuditEntryWithWalletState: async () => ({
        entry: {
          id: 'entry-revoke-1',
          userId: SEED_IDS.CUSTOMER_ALICE,
          holderType: 'CUSTOMER' as const,
          holderId: SEED_IDS.CUSTOMER_ALICE,
          orderId: 'ord-1',
          issuerScope: 'PLATFORM' as const,
          issuerBrandId: null,
          pointsDelta: 100,
        },
        walletState: {
          holderType: 'CUSTOMER' as const,
          holderId: SEED_IDS.CUSTOMER_ALICE,
          issuerScope: 'PLATFORM' as const,
          issuerBrandId: null,
          availablePoints: 100,
          heldPoints: 0,
          pendingMaturationPoints: 0,
        },
      }),
    };

    const req = buildPlatformAdminContext();
    const handler = new AuditLoyaltyEntryCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      fakeLookup as never,
      new AuthorizationPolicy(req),
      req,
    );

    const res = await handler.execute({
      entryId: 'entry-revoke-1',
      action: 'REVOKE',
      reason: 'Confirmed chargeback fraud',
    });

    const expectedStreamId = resolveWalletStreamId({
      holderType: 'CUSTOMER',
      holderId: SEED_IDS.CUSTOMER_ALICE,
      issuerScope: 'PLATFORM',
      issuerBrandId: null,
    });

    expect(res.ok).toBe(true);
    expect(rehydratedStreamId).toBe(expectedStreamId);
    expect(committedStreamId).toBe(expectedStreamId);
  });
});
