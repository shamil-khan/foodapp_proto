import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandTable,
  CategoryTable,
  type KdsRoutingTarget,
  MenuItemTable,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput } from '@/orders/application/cart-service';
import { resolveItemModifiers } from '@/orders/application/order-pricing-helpers';
import { type HydratedCartLineInput, OrderAggregate } from '@/orders/domain/order-aggregate';
import type {
  OrderChannel,
  OrderPaymentMode,
  OrderStateMachineCode,
} from '@/orders/domain/order-events';
import type { OrderRepository } from '@/orders/infrastructure/order-repository';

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

export interface SyncPosOrdersCommand
  extends Command<
    Result<{
      readonly syncedCount: number;
      readonly results: readonly {
        readonly clientOrderId: string;
        readonly orderId: string;
        readonly status: 'SYNCED' | 'DUPLICATE_SKIPPED';
      }[];
    }>
  > {
  readonly orders: readonly OfflinePosOrderBatchItem[];
}

/**
 * Batch-syncs offline POS terminal receipts (max 50 per batch) with branch-scoped
 * clientOrderId deduplication and strict menu item & modifier validation.
 */
export class SyncPosOrdersHandler
  implements
    CommandHandler<
      SyncPosOrdersCommand,
      Result<{
        readonly syncedCount: number;
        readonly results: readonly {
          readonly clientOrderId: string;
          readonly orderId: string;
          readonly status: 'SYNCED' | 'DUPLICATE_SKIPPED';
        }[];
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly orderRepo: OrderRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    orderRepo: OrderRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.orderRepo = orderRepo;
    this.authz = authz;
    this.request = request;
  }

  private async hydratePosLines(
    brandId: string,
    items: readonly CartLineInput[],
  ): Promise<Result<HydratedCartLineInput[]>> {
    const mCols = MenuItemTable.cols;
    const cCols = CategoryTable.cols;
    const out: HydratedCartLineInput[] = [];

    for (const item of items) {
      const mQ = sqlSelect(MenuItemTable).whereEq(mCols.id, item.menuItemId).activeOnly().compile();
      const mRow = await this.uow.queryOne(mQ);
      if (!mRow) {
        return err(
          new DomainError('ITEM_NOT_FOUND', `Menu item ${item.menuItemId} not found.`, 404),
        );
      }

      const cQ = sqlSelect(CategoryTable)
        .select([
          cCols.brandId,
        ])
        .whereEq(cCols.id, mRow.categoryId)
        .activeOnly()
        .compile();
      const cRow = await this.uow.queryOne(cQ);
      if (cRow?.brandId !== brandId) {
        return err(
          new DomainError('TENANT_FORBIDDEN', 'Offline POS item belongs to another brand.', 403),
        );
      }

      const modsRes = await resolveItemModifiers(this.uow, item.menuItemId, item.modifierIds);
      if (!modsRes.ok) return modsRes;

      out.push({
        lineId: crypto.randomUUID(),
        menuItemId: mRow.id,
        itemName: mRow.name,
        quantity: item.quantity,
        unitPrice: new Decimal(mRow.basePrice),
        vatRatePercent: new Decimal(mRow.vatRate),
        allergenFlags: mRow.allergenFlags ?? [],
        kdsTarget: mRow.kdsTarget as KdsRoutingTarget,
        modifiers: modsRes.value,
      });
    }

    return ok(out);
  }

  private async loadBranchAndCurrency(branchId: string): Promise<
    Result<{
      readonly brandId: string;
      readonly stateMachineCode: OrderStateMachineCode;
      readonly currencyCode: string;
    }>
  > {
    const bCols = BrandBranchTable.cols;
    const branch = await this.uow.queryOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
          bCols.stateMachineCode,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    if (!branch) return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));

    const rCols = BrandTable.cols;
    const brandRow = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, branch.brandId)
        .activeOnly()
        .compile(),
    );
    if (!brandRow) return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));

    return ok({
      brandId: branch.brandId,
      stateMachineCode: branch.stateMachineCode as OrderStateMachineCode,
      currencyCode: brandRow.currencyCode,
    });
  }

  async execute(cmd: SyncPosOrdersCommand): Promise<
    Result<{
      readonly syncedCount: number;
      readonly results: readonly {
        readonly clientOrderId: string;
        readonly orderId: string;
        readonly status: 'SYNCED' | 'DUPLICATE_SKIPPED';
      }[];
    }>
  > {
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

    const contextRes = await this.loadBranchAndCurrency(branchId);
    if (!contextRes.ok) return contextRes;
    const { brandId, stateMachineCode, currencyCode } = contextRes.value;

    const syncedAt = new Date();
    const results: {
      clientOrderId: string;
      orderId: string;
      status: 'SYNCED' | 'DUPLICATE_SKIPPED';
    }[] = [];

    for (const item of cmd.orders) {
      const existingOrderId = await this.orderRepo.findByBranchIdempotencyKey(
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

      const hydrated = await this.hydratePosLines(brandId, item.items);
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

      await this.orderRepo.save(aggRes.value);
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
