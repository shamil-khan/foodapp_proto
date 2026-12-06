import {
  type DbExecutor,
  LoyaltyLedgerTable,
  LoyaltyProgramPolicyTable,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
  UserTable,
} from '@foodapp/db';
import type Decimal from 'decimal.js';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  ClockPort,
  HeldPointsQuote,
  HoldCheckoutPointsInput,
  LoyaltySettlementPort,
} from '@/loyalty/application/loyalty-ports';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import type {
  LoyaltyEntryStatus,
  LoyaltyIssuerScope,
  LoyaltyProgramStatus,
} from '@/loyalty/domain/loyalty-events';
import type { LoyaltyRepository } from '@/loyalty/infrastructure/loyalty-repository';

const DAY_MS = 86_400_000;

export class LoyaltySettlementService implements LoyaltySettlementPort {
  private readonly uow: UnitOfWork;
  private readonly repo: LoyaltyRepository;
  private readonly clock: ClockPort;

  constructor(uow: UnitOfWork, repo: LoyaltyRepository, clock: ClockPort) {
    this.uow = uow;
    this.repo = repo;
    this.clock = clock;
  }

  private runInTx<T>(
    externalTx: DbExecutor | undefined,
    work: (tx: DbExecutor) => Promise<T>,
  ): Promise<T> {
    return externalTx ? work(externalTx) : this.uow.transaction(work);
  }

  async holdCheckoutPoints(
    input: HoldCheckoutPointsInput,
    actorId: string,
    externalTx?: DbExecutor,
  ): Promise<Result<HeldPointsQuote>> {
    const issuerBrandId = input.issuerScope === 'MERCHANT' ? input.brandId : null;
    const policy = await this.repo.getProgramPolicy(input.issuerScope, issuerBrandId);

    return await this.runInTx(externalTx, async (tx) => {
      await tx.executeRaw(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `loyalty:CUSTOMER:${input.userId}:${input.issuerScope}:${issuerBrandId ?? 'PLATFORM'}`,
      ]);

      const state = await this.repo.loadWalletState(
        {
          holderType: 'CUSTOMER',
          holderId: input.userId,
          issuerScope: input.issuerScope,
          issuerBrandId,
        },
        tx,
      );

      const wallet = LoyaltyWalletAggregate.fromSnapshot(input.userId, state);
      const holdRes = wallet.holdForCheckout(
        {
          orderId: input.orderId,
          pointsToHold: input.pointsToHold,
          programStatus: policy.status,
          allowLoyaltyRedeem: input.allowLoyaltyRedeem,
        },
        {
          actorId,
          brandId: input.brandId,
        },
      );
      if (!holdRes.ok) return holdRes;

      await this.repo.appendEntry(
        {
          userId: input.userId,
          holderType: 'CUSTOMER',
          holderId: input.userId,
          orderId: input.orderId,
          issuerScope: input.issuerScope,
          issuerBrandId,
          txType: 'HELD',
          sourceType: 'ORDER_REDEEM_HOLD',
          status: 'HELD',
          pointsDelta: -Math.abs(input.pointsToHold),
          actorId,
        },
        tx,
      );

      const discount = roundMoney(policy.currencyPerPoint.mul(input.pointsToHold));
      return ok({
        pointsHeld: input.pointsToHold,
        discount,
        issuerScope: input.issuerScope,
      });
    });
  }

  async releaseCheckoutHold(
    orderId: string,
    userId: string,
    reason: string,
    actorId: string,
    externalTx?: DbExecutor,
  ): Promise<void> {
    const lCols = LoyaltyLedgerTable.cols;

    await this.runInTx(externalTx, async (tx) => {
      const q = sqlSelect(LoyaltyLedgerTable)
        .select([
          lCols.id,
          lCols.pointsDelta,
          lCols.issuerScope,
          lCols.issuerBrandId,
        ])
        .whereEq(lCols.orderId, orderId)
        .whereEq(lCols.holderId, userId)
        .whereEq(lCols.status, 'HELD')
        .activeOnly()
        .compile();

      const rows = await tx.queryMany(q);
      for (const row of rows) {
        await this.repo.updateEntryStatus(row.id, 'RELEASED', actorId, reason, tx);
        await this.repo.appendEntry(
          {
            userId,
            holderType: 'CUSTOMER',
            holderId: userId,
            orderId,
            issuerScope: row.issuerScope as LoyaltyIssuerScope,
            issuerBrandId: row.issuerBrandId,
            txType: 'RELEASED',
            sourceType: 'ORDER_HOLD_RELEASE',
            status: 'RELEASED',
            pointsDelta: Math.abs(row.pointsDelta),
            referenceEntryId: row.id,
            auditReason: reason,
            actorId,
          },
          tx,
        );
      }
    });
  }

  async settleOrderLoyalty(params: {
    readonly orderId: string;
    readonly userId: string;
    readonly brandId: string;
    readonly netFoodSubtotal: Decimal;
    readonly allowLoyaltyEarn: boolean;
    readonly actorId: string;
    readonly tx?: DbExecutor;
  }): Promise<void> {
    const policy = params.allowLoyaltyEarn
      ? await this.repo.getProgramPolicy('PLATFORM', null)
      : null;

    await this.runInTx(params.tx, async (tx) => {
      const lCols = LoyaltyLedgerTable.cols;
      const holdQ = sqlSelect(LoyaltyLedgerTable)
        .select([
          lCols.id,
        ])
        .whereEq(lCols.orderId, params.orderId)
        .whereEq(lCols.holderId, params.userId)
        .whereEq(lCols.status, 'HELD')
        .activeOnly()
        .compile();
      const holds = await tx.queryMany(holdQ);
      for (const hold of holds) {
        await this.repo.updateEntryStatus(hold.id, 'REDEEMED', params.actorId, undefined, tx);
      }

      if (!policy || !params.allowLoyaltyEarn || params.netFoodSubtotal.lte(0)) return;
      if (policy.status === 'FROZEN') return;

      const pointsEarned = policy.pointsPerCurrencyUnit
        .mul(params.netFoodSubtotal)
        .floor()
        .toNumber();
      if (pointsEarned <= 0) return;

      const now = this.clock.now();
      const maturesAt = new Date(now.getTime() + policy.maturationDays * DAY_MS);
      const expiresAt = new Date(maturesAt.getTime() + policy.expiryDays * DAY_MS);

      await this.repo.appendEntry(
        {
          userId: params.userId,
          holderType: 'CUSTOMER',
          holderId: params.userId,
          orderId: params.orderId,
          issuerScope: 'PLATFORM',
          txType: 'EARNED',
          sourceType: 'ORDER_EARN',
          status: 'PENDING_MATURATION',
          pointsDelta: pointsEarned,
          maturesAt,
          expiresAt,
          actorId: params.actorId,
        },
        tx,
      );
    });
  }

  async redeemMerchantPointsForFeeOffset(params: {
    readonly brandId: string;
    readonly settlementId: string;
    readonly maxOffset: Decimal;
    readonly actorId: string;
    readonly tx?: DbExecutor;
  }): Promise<{
    readonly pointsRedeemed: number;
    readonly offset: Decimal;
  }> {
    const policy = await this.repo.getProgramPolicy('PLATFORM', null);
    if (policy.status !== 'ACTIVE' || params.maxOffset.lte(0)) {
      return {
        pointsRedeemed: 0,
        offset: roundMoney(0),
      };
    }
    return await this.runInTx(params.tx, async (tx) => {
      await tx.executeRaw(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `loyalty:MERCHANT:${params.brandId}:PLATFORM:PLATFORM`,
      ]);
      const wallet = await this.repo.loadWalletState(
        {
          holderType: 'MERCHANT',
          holderId: params.brandId,
          issuerScope: 'PLATFORM',
          issuerBrandId: null,
        },
        tx,
      );
      if (wallet.availablePoints <= 0) {
        return {
          pointsRedeemed: 0,
          offset: roundMoney(0),
        };
      }
      const maxPointsNeeded = params.maxOffset.div(policy.currencyPerPoint).floor().toNumber();
      const pointsToRedeem = Math.min(wallet.availablePoints, maxPointsNeeded);
      if (pointsToRedeem <= 0) {
        return {
          pointsRedeemed: 0,
          offset: roundMoney(0),
        };
      }

      const offset = roundMoney(policy.currencyPerPoint.mul(pointsToRedeem));
      const uCols = UserTable.cols;
      const actorUser = await tx.queryOne(
        sqlSelect(UserTable)
          .select([
            uCols.id,
          ])
          .whereEq(uCols.id, params.actorId)
          .take(1)
          .compile(),
      );
      const ledgerUserId =
        actorUser?.id ??
        (
          await tx.queryOne(
            sqlSelect(UserTable)
              .select([
                uCols.id,
              ])
              .activeOnly()
              .take(1)
              .compile(),
          )
        )?.id ??
        params.actorId;

      await this.repo.appendEntry(
        {
          userId: ledgerUserId,
          holderType: 'MERCHANT',
          holderId: params.brandId,
          issuerScope: 'PLATFORM',
          txType: 'REDEEMED',
          sourceType: 'B2B_SETTLEMENT_OFFSET',
          status: 'REDEEMED',
          pointsDelta: -pointsToRedeem,
          auditReason: `Applied to MerchantSettlement ${params.settlementId}`,
          actorId: params.actorId,
        },
        tx,
      );

      return {
        pointsRedeemed: pointsToRedeem,
        offset,
      };
    });
  }
}

export interface UpdateLoyaltyGovernanceCommand extends Command<Result<void>> {
  readonly issuerScope: LoyaltyIssuerScope;
  readonly brandId?: string | null;
  readonly status: LoyaltyProgramStatus;
  readonly freezeExpiry?: boolean;
  readonly statusReason: string;
}

export class UpdateLoyaltyGovernanceHandler
  implements CommandHandler<UpdateLoyaltyGovernanceCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateLoyaltyGovernanceCommand): Promise<Result<void>> {
    if (cmd.issuerScope === 'PLATFORM' && !this.authz.isPlatformAdmin()) {
      return err(
        new DomainError('FORBIDDEN', 'Platform admin required for platform loyalty freeze.', 403),
      );
    }
    if (cmd.issuerScope === 'MERCHANT') {
      if (!cmd.brandId) {
        return err(new DomainError('MISSING_TENANT', 'brandId is required.', 400));
      }
      const access = this.authz.assertBrandAccess(
        cmd.brandId,
        'pricing:policy:manage',
        'platform:support:loyalty-governance',
      );
      if (!access.ok) return access;
    }

    const pCols = LoyaltyProgramPolicyTable.cols;
    const builder = sqlUpdate(LoyaltyProgramPolicyTable)
      .set({
        status: cmd.status,
        freezeExpiry: cmd.freezeExpiry ?? cmd.status === 'FROZEN',
        statusReason: cmd.statusReason.trim(),
      })
      .withAuditBump(this.request.actorId)
      .whereEq(pCols.issuerScope, cmd.issuerScope)
      .whereNull(pCols.deletedAt);

    if (cmd.issuerScope === 'MERCHANT' && cmd.brandId) {
      builder.whereEq(pCols.brandId, cmd.brandId);
    } else {
      builder.whereNull(pCols.brandId);
    }

    await this.uow.execute(builder.compile());
    return ok(undefined);
  }
}

export interface AuditLoyaltyEntryCommand extends Command<Result<void>> {
  readonly entryId: string;
  readonly action: 'HOLD' | 'APPROVE' | 'REVOKE';
  readonly reason: string;
}

export class AuditLoyaltyEntryHandler
  implements CommandHandler<AuditLoyaltyEntryCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly repo: LoyaltyRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    repo: LoyaltyRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.repo = repo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: AuditLoyaltyEntryCommand): Promise<Result<void>> {
    if (!this.authz.isPlatformAdmin()) {
      return err(
        new DomainError('FORBIDDEN', 'Platform admin required for loyalty audit actions.', 403),
      );
    }
    const lCols = LoyaltyLedgerTable.cols;
    const sel = sqlSelect(LoyaltyLedgerTable).whereEq(lCols.id, cmd.entryId).activeOnly().compile();
    const row = await this.uow.queryOne(sel);
    if (!row) {
      return err(new DomainError('ENTRY_NOT_FOUND', 'Loyalty ledger entry not found.', 404));
    }

    if (cmd.action === 'REVOKE') {
      await this.uow.transaction(async (tx) => {
        await this.repo.updateEntryStatus(row.id, 'REVOKED', this.request.actorId, cmd.reason, tx);
        await this.repo.appendEntry(
          {
            userId: row.userId,
            holderType: row.holderType as 'CUSTOMER' | 'MERCHANT',
            holderId: row.holderId ?? row.userId,
            orderId: row.orderId,
            issuerScope: row.issuerScope as LoyaltyIssuerScope,
            issuerBrandId: row.issuerBrandId,
            txType: 'REVOKED',
            sourceType: 'AUDIT_CLAWBACK',
            status: 'REVOKED',
            pointsDelta: -Math.abs(row.pointsDelta),
            referenceEntryId: row.id,
            auditReason: cmd.reason,
            actorId: this.request.actorId,
          },
          tx,
        );
      });
      return ok(undefined);
    }

    const nextStatus: LoyaltyEntryStatus = cmd.action === 'HOLD' ? 'AUDIT_HOLD' : 'AVAILABLE';
    await this.repo.updateEntryStatus(row.id, nextStatus, this.request.actorId, cmd.reason);
    return ok(undefined);
  }
}
