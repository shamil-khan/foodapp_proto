import * as crypto from 'node:crypto';
import type Decimal from 'decimal.js';
import type { PaymentGatewayPort } from '@/billing/application/payment-gateway-port';
import { FinancialLedgerAggregate } from '@/billing/domain/financial-ledger-aggregate';
import type {
  BillingLookupAdapter,
  RefundTargetOrderRecord,
} from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { RedisClientType } from '@/core/di/core-tokens';
import { roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface RefundOrderResultDto {
  readonly refundReference: string;
}

export interface RefundOrderCommand extends Command<RefundOrderResultDto> {
  readonly orderId: string;
  readonly amount: string;
  readonly reason: string;
}

// Atomic compare-and-delete Lua script so a timed-out worker never deletes a newer lock
const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

// Issues a full or partial gateway refund and records BillingRefundRecorded via FinancialLedgerAggregate
export class RefundOrderCommandHandler
  implements CommandHandler<RefundOrderCommand, RefundOrderResultDto>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly gateway: PaymentGatewayPort;
  private readonly redis: RedisClientType;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;
  private connectPromise: Promise<unknown> | null = null;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    gateway: PaymentGatewayPort,
    redis: RedisClientType,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.gateway = gateway;
    this.redis = redis;
    this.authz = authz;
    this.request = request;
  }

  // Ensures Redis socket is open without concurrent connect() races
  private async ensureRedisOpen(): Promise<void> {
    if (this.redis.isOpen) return;
    if (!this.connectPromise) {
      this.connectPromise = this.redis.connect().finally(() => {
        this.connectPromise = null;
      });
    }
    await this.connectPromise;
  }

  async execute(cmd: RefundOrderCommand): Promise<Result<RefundOrderResultDto>> {
    const order = await this.lookup.findOrderForRefund(cmd.orderId);
    if (!order) {
      return err(new DomainError('ORDER_NOT_FOUND', 'Order not found.', 404));
    }

    const access = this.authz.assertBranchAccess(order.branchId, 'orders:refund:create');
    if (!access.ok) return access;

    const refundAmt = roundMoney(cmd.amount);
    const grossTotal = roundMoney(order.totalAmount);
    if (refundAmt.lte(0) || refundAmt.gt(grossTotal)) {
      return err(new DomainError('INVALID_REFUND', 'Refund amount exceeds order total.', 400));
    }

    // Resolve owning brandId even when request.brandId is undefined or empty string
    const brandId =
      this.request.brandId && this.request.brandId.length > 0
        ? this.request.brandId
        : ((await this.lookup.findBrandIdByBranch(order.branchId)) ?? '');

    if (!brandId) {
      return err(
        new DomainError('BRAND_NOT_FOUND', 'Unable to resolve owning brand for order.', 404),
      );
    }

    // Serialize concurrent refund requests per order before checking cumulative totals and calling gateway
    await this.ensureRedisOpen();
    const lockKey = `billing:refund:lock:${order.id}`;
    const lockToken = crypto.randomUUID();
    const acquired = await this.redis.set(lockKey, lockToken, {
      NX: true,
      EX: 30,
    });
    if (acquired !== 'OK') {
      return err(
        new DomainError(
          'REFUND_IN_PROGRESS',
          'Another refund for this order is currently in progress. Please retry.',
          409,
        ),
      );
    }

    try {
      return await this.executeLockedRefund(order, brandId, grossTotal, refundAmt, cmd.reason);
    } finally {
      await this.redis
        .eval(RELEASE_LOCK_LUA, {
          keys: [
            lockKey,
          ],
          arguments: [
            lockToken,
          ],
        })
        .catch(() => undefined);
    }
  }

  // Rehydrates ledger, validates cumulative refund cap, executes gateway refund, and commits events
  private async executeLockedRefund(
    order: RefundTargetOrderRecord,
    brandId: string,
    grossTotal: Decimal,
    refundAmt: Decimal,
    reason: string,
  ): Promise<Result<RefundOrderResultDto>> {
    // Rehydrate purely from PgEventStore when stream exists; only load v0 SQL baseline on first event
    let ledger = await this.rehydrator.rehydrate(brandId, FinancialLedgerAggregate.empty);
    if (!ledger) {
      const baseline = await this.lookup.loadLedgerBaseline(brandId);
      ledger = FinancialLedgerAggregate.fromSnapshot(brandId, baseline);
    }

    const eventStreamRefunded = roundMoney(ledger.snapshot.refundedByOrderId[order.id] ?? '0.00');
    const sqlLedgerRefunded = roundMoney(await this.lookup.getRefundedAmountForOrder(order.id));
    const cumulativeRefunded = sqlLedgerRefunded.gt(eventStreamRefunded)
      ? sqlLedgerRefunded
      : eventStreamRefunded;
    if (cumulativeRefunded.plus(refundAmt).gt(grossTotal)) {
      return err(
        new DomainError('INVALID_REFUND', 'Cumulative refund amount exceeds order total.', 400),
      );
    }

    const gwRes = await this.gateway.refundCharge({
      providerReference: order.idempotencyKey ?? order.id,
      amount: refundAmt,
      reason,
    });
    if (gwRes.status === 'FAILED') {
      return err(new DomainError('GATEWAY_REFUND_FAILED', 'Payment gateway rejected refund.', 502));
    }

    const recorded = ledger.recordRefund(
      {
        orderId: order.id,
        branchId: order.branchId,
        brandId,
        orderGrossTotal: grossTotal,
        refundAmount: refundAmt,
        gatewayRefundReference: gwRes.refundReference,
        reason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!recorded.ok) return recorded;

    try {
      await this.committer.commit(ledger);
    } catch (error) {
      if (error instanceof DomainError) return err(error);
      throw error;
    }

    return ok({
      refundReference: gwRes.refundReference,
    });
  }
}
