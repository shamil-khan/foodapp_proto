import { LoyaltyLedgerTable, LoyaltyProgramPolicyTable, sqlSelect, UserTable } from '@foodapp/db';
import Decimal from 'decimal.js';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { LoyaltyWalletState } from '@/loyalty/domain/loyalty-aggregate';
import type {
  LoyaltyHolderType,
  LoyaltyIssuerScope,
  LoyaltyProgramStatus,
} from '@/loyalty/domain/loyalty-events';

export interface LoyaltyPolicyRecord {
  readonly id: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly brandId: string | null;
  readonly status: LoyaltyProgramStatus;
  readonly maturationDays: number;
  readonly expiryDays: number;
  readonly freezeExpiry: boolean;
  readonly pointsPerCurrencyUnit: Decimal;
  readonly currencyPerPoint: Decimal;
}

export interface AuditLedgerEntryRecord {
  readonly id: string;
  readonly userId: string;
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly orderId: string | null;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
  readonly pointsDelta: number;
}

export interface HeldOrderPointsSummary {
  readonly pointsHeld: number;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
}

const AVAILABLE_LEDGER_STATUSES = new Set<string>([
  'AVAILABLE',
  'REVOKED',
  'EXPIRED',
  'REDEEMED',
]);

// Derives a deterministic UUIDv4 stream ID per (holderType, holderId, issuerScope, issuerBrandId)
export function resolveWalletStreamId(params: {
  readonly holderType: LoyaltyHolderType;
  readonly holderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly issuerBrandId: string | null;
}): string {
  return consumerScopedEventId(
    params.holderId,
    `${params.holderType}:${params.issuerScope}:${params.issuerBrandId ?? 'PLATFORM'}`,
  );
}

// Aggregates raw ledger status/delta pairs into available, held, and pending maturation totals
function reduceLedgerBalances(
  rows: readonly {
    readonly status: string;
    readonly pointsDelta: number;
  }[],
): {
  availablePoints: number;
  heldPoints: number;
  pendingMaturationPoints: number;
} {
  let availablePoints = 0;
  let heldPoints = 0;
  let pendingMaturationPoints = 0;

  for (const r of rows) {
    if (AVAILABLE_LEDGER_STATUSES.has(r.status)) {
      availablePoints += r.pointsDelta;
    } else if (r.status === 'HELD') {
      heldPoints += Math.abs(r.pointsDelta);
      availablePoints += r.pointsDelta;
    } else if (r.status === 'PENDING_MATURATION' || r.status === 'AUDIT_HOLD') {
      pendingMaturationPoints += r.pointsDelta;
    }
  }

  return {
    availablePoints,
    heldPoints,
    pendingMaturationPoints,
  };
}

// Pure read-only lookup and v0 baseline loader for Loyalty commands, queries, and settlement services
export class LoyaltyLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  // Loads active governance policy for PLATFORM or MERCHANT scope with default fallback
  async getProgramPolicy(
    issuerScope: LoyaltyIssuerScope,
    brandId: string | null,
  ): Promise<LoyaltyPolicyRecord> {
    const pCols = LoyaltyProgramPolicyTable.cols;
    const builder = sqlSelect(LoyaltyProgramPolicyTable)
      .whereEq(pCols.issuerScope, issuerScope)
      .activeOnly();

    if (issuerScope === 'MERCHANT' && brandId) {
      builder.whereEq(pCols.brandId, brandId);
    } else {
      builder.whereNull(pCols.brandId);
    }

    const row = await this.readRepo.findOne(builder.take(1).compile());
    if (!row) {
      return {
        id: 'default-policy',
        issuerScope,
        brandId,
        status: 'ACTIVE',
        maturationDays: 14,
        expiryDays: 365,
        freezeExpiry: false,
        pointsPerCurrencyUnit: new Decimal(10),
        currencyPerPoint: new Decimal('0.01'),
      };
    }

    return {
      id: row.id,
      issuerScope: row.issuerScope as LoyaltyIssuerScope,
      brandId: row.brandId,
      status: row.status as LoyaltyProgramStatus,
      maturationDays: row.maturationDays,
      expiryDays: row.expiryDays,
      freezeExpiry: row.freezeExpiry,
      pointsPerCurrencyUnit: new Decimal(row.pointsPerCurrencyUnit),
      currencyPerPoint: new Decimal(row.currencyPerPoint),
    };
  }

  // Computes current wallet balances from LoyaltyLedgerTable rows for read queries
  async loadWalletState(params: {
    readonly holderType: LoyaltyHolderType;
    readonly holderId: string;
    readonly issuerScope: LoyaltyIssuerScope;
    readonly issuerBrandId: string | null;
  }): Promise<LoyaltyWalletState> {
    const lCols = LoyaltyLedgerTable.cols;
    const builder = sqlSelect(LoyaltyLedgerTable)
      .select([
        lCols.status,
        lCols.pointsDelta,
      ])
      .whereEq(lCols.holderType, params.holderType)
      .whereEq(lCols.holderId, params.holderId)
      .whereEq(lCols.issuerScope, params.issuerScope)
      .activeOnly();

    if (params.issuerScope === 'MERCHANT' && params.issuerBrandId) {
      builder.whereEq(lCols.issuerBrandId, params.issuerBrandId);
    } else {
      builder.whereNull(lCols.issuerBrandId);
    }

    const rows = await this.readRepo.findMany(builder.compile());
    const totals = reduceLedgerBalances(rows);

    return {
      holderType: params.holderType,
      holderId: params.holderId,
      issuerScope: params.issuerScope,
      issuerBrandId: params.issuerBrandId,
      availablePoints: totals.availablePoints,
      heldPoints: totals.heldPoints,
      pendingMaturationPoints: totals.pendingMaturationPoints,
    };
  }

  // Computes v0 baseline from direct-SQL seeded/matured entries not emitted by LoyaltyWalletAggregate
  async loadEventSourceBaseline(params: {
    readonly holderType: LoyaltyHolderType;
    readonly holderId: string;
    readonly issuerScope: LoyaltyIssuerScope;
    readonly issuerBrandId: string | null;
  }): Promise<LoyaltyWalletState> {
    const lCols = LoyaltyLedgerTable.cols;
    const builder = sqlSelect(LoyaltyLedgerTable)
      .select([
        lCols.status,
        lCols.pointsDelta,
        lCols.sourceType,
      ])
      .whereEq(lCols.holderType, params.holderType)
      .whereEq(lCols.holderId, params.holderId)
      .whereEq(lCols.issuerScope, params.issuerScope)
      .activeOnly();

    if (params.issuerScope === 'MERCHANT' && params.issuerBrandId) {
      builder.whereEq(lCols.issuerBrandId, params.issuerBrandId);
    } else {
      builder.whereNull(lCols.issuerBrandId);
    }

    const rows = await this.readRepo.findMany(builder.compile());
    // Exclude event-projected transitions so PgEventStore replay does not double-count them
    const eventProjectedSources = new Set([
      'ORDER_REDEEM_HOLD',
      'ORDER_HOLD_RELEASE',
      'ORDER_EARN',
      'B2B_SETTLEMENT_OFFSET',
      'AUDIT_CLAWBACK',
    ]);
    const v0Rows = rows.filter((r) => !eventProjectedSources.has(r.sourceType));
    const totals = reduceLedgerBalances(v0Rows);

    return {
      holderType: params.holderType,
      holderId: params.holderId,
      issuerScope: params.issuerScope,
      issuerBrandId: params.issuerBrandId,
      availablePoints: totals.availablePoints,
      heldPoints: totals.heldPoints,
      pendingMaturationPoints: totals.pendingMaturationPoints,
    };
  }

  // Sums active HELD points and resolves wallet scope for a customer order
  async findHeldPointsForOrder(
    orderId: string,
    userId: string,
  ): Promise<HeldOrderPointsSummary | null> {
    const lCols = LoyaltyLedgerTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(LoyaltyLedgerTable)
        .select([
          lCols.pointsDelta,
          lCols.issuerScope,
          lCols.issuerBrandId,
        ])
        .whereEq(lCols.orderId, orderId)
        .whereEq(lCols.holderId, userId)
        .whereEq(lCols.status, 'HELD')
        .activeOnly()
        .compile(),
    );
    const first = rows[0];
    if (!first) return null;

    const pointsHeld = rows.reduce((sum, row) => sum + Math.abs(row.pointsDelta), 0);
    return {
      pointsHeld,
      issuerScope: first.issuerScope as LoyaltyIssuerScope,
      issuerBrandId: first.issuerBrandId,
    };
  }

  // Loads target ledger entry and v0 wallet baseline for admin compliance audit actions
  async findAuditEntryWithWalletState(entryId: string): Promise<{
    readonly entry: AuditLedgerEntryRecord;
    readonly walletState: LoyaltyWalletState;
  } | null> {
    const lCols = LoyaltyLedgerTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(LoyaltyLedgerTable).whereEq(lCols.id, entryId).activeOnly().compile(),
    );
    if (!row) return null;

    const holderType = row.holderType as LoyaltyHolderType;
    const holderId = row.holderId ?? row.userId;
    const issuerScope = row.issuerScope as LoyaltyIssuerScope;
    const walletState = await this.loadEventSourceBaseline({
      holderType,
      holderId,
      issuerScope,
      issuerBrandId: row.issuerBrandId,
    });

    return {
      entry: {
        id: row.id,
        userId: row.userId,
        holderType,
        holderId,
        orderId: row.orderId,
        issuerScope,
        issuerBrandId: row.issuerBrandId,
        pointsDelta: row.pointsDelta,
      },
      walletState,
    };
  }

  // Resolves a valid User FK ID when recording B2B merchant ledger entries initiated by staff
  async resolveLedgerUserId(preferredActorId: string): Promise<string> {
    const uCols = UserTable.cols;
    const direct = await this.readRepo.findOne(
      sqlSelect(UserTable)
        .select([
          uCols.id,
        ])
        .whereEq(uCols.id, preferredActorId)
        .take(1)
        .compile(),
    );
    if (direct) return direct.id;

    const fallback = await this.readRepo.findOne(
      sqlSelect(UserTable)
        .select([
          uCols.id,
        ])
        .activeOnly()
        .take(1)
        .compile(),
    );
    return fallback?.id ?? preferredActorId;
  }
}
