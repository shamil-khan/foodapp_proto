import * as crypto from 'node:crypto';
import Decimal from 'decimal.js';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput } from '@/orders/application/cart-service';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type { OrderChannel, OrderPaymentMode } from '@/orders/domain/order-events';
import type { OrderLookupAdapter } from '@/orders/infrastructure/order-lookup-adapter';

export interface OfflinePosOrderBatchItem {
  readonly clientOrderId: string;
  readonly posTerminalId: string;
  readonly posReceiptNumber: string;
  readonly occurredAt: string;
  readonly orderSource: OrderChannel;
  readonly paymentMethod: OrderPaymentMode;
  readonly diningTableId?: string;
  readonly customerId?: string;
  readonly tipAmount?: number;
  readonly items: readonly CartLineInput[];
}

export interface SyncPosOrdersResultItemDto {
  readonly clientOrderId: string;
  readonly orderId: string;
  readonly status: 'SYNCED' | 'DUPLICATE_SKIPPED';
}

export interface SyncPosOrdersResultDto {
  readonly syncedCount: number;
  readonly results: readonly SyncPosOrdersResultItemDto[];
}

export interface SyncPosOrdersCommand extends Command<SyncPosOrdersResultDto> {
  readonly orders: readonly OfflinePosOrderBatchItem[];
}

// Batch-syncs offline POS terminal receipts (max 50 per batch) with branch-scoped clientOrderId deduplication
export class SyncPosOrdersCommandHandler
  implements CommandHandler<SyncPosOrdersCommand, SyncPosOrdersResultDto>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: OrderLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: OrderLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SyncPosOrdersCommand): Promise<Result<SyncPosOrdersResultDto>> {
    const branchId = this.request.branchId;
    if (!branchId) {
      return err(new DomainError('MISSING_BRANCH', 'Active branch session required.', 403));
    }
    const access = this.authz.assertBranchAccess(branchId, 'orders:place');
    if (!access.ok) return access;

    if (cmd.orders.length === 0 || cmd.orders.length > 50) {
      return err(
        new DomainError('INVALID_BATCH_SIZE', 'POS sync batch must contain 1 to 50 orders.', 400),
      );
    }

    const contextRes = await this.lookup.findBranchAndCurrencyForPosSync(branchId);
    if (!contextRes.ok) return contextRes;
    const { brandId, stateMachineCode, currencyCode } = contextRes.value;

    const syncedAt = new Date();
    const results: SyncPosOrdersResultItemDto[] = [];

    for (const item of cmd.orders) {
      const existingOrderId = await this.lookup.findExistingOrderIdByKey(
        branchId,
        item.clientOrderId,
      );
      if (existingOrderId) {
        results.push({
          clientOrderId: item.clientOrderId,
          orderId: existingOrderId,
          status: 'DUPLICATE_SKIPPED',
        });
        continue;
      }

      const hydrated = await this.lookup.hydrateOfflinePosLines(brandId, item.items);
      if (!hydrated.ok) return hydrated;

      const orderId = crypto.randomUUID();
      const meta = {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      };

      const aggRes = OrderAggregate.createOrder(
        orderId,
        {
          branchId,
          brandId,
          currencyCode,
          customerId: item.customerId,
          diningTableId: item.diningTableId,
          orderSource: item.orderSource,
          stateMachineCode,
          paymentMethod: item.paymentMethod,
          requiresOnlineCapture: false,
          idempotencyKey: item.clientOrderId,
          posTerminalId: item.posTerminalId,
          posReceiptNumber: item.posReceiptNumber,
          occurredAt: new Date(item.occurredAt),
          syncedAt,
          lines: hydrated.value,
        },
        meta,
      );
      if (!aggRes.ok) return aggRes;

      const settleRes = aggRes.value.settleBill(
        {
          paymentMethod: item.paymentMethod,
          tipAmount: new Decimal(item.tipAmount ?? 0),
        },
        meta,
      );
      if (!settleRes.ok) return settleRes;

      await this.committer.commit(aggRes.value);
      results.push({
        clientOrderId: item.clientOrderId,
        orderId,
        status: 'SYNCED',
      });
    }

    return ok({
      syncedCount: results.filter((r) => r.status === 'SYNCED').length,
      results,
    });
  }
}
