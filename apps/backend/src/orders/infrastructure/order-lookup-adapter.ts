import {
  BrandBranchTable,
  BrandRiskHoldTable,
  BrandTable,
  CatalogItemTable,
  CategoryTable,
  type KdsRoutingTarget,
  OrderTable,
  sqlSelect,
  type UnitOfWork,
  UserTable,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput } from '@/orders/application/cart-service';
import {
  type BranchRuntimePolicy,
  evaluatePromoCode,
  hydrateOrderLines,
  loadBranchPolicy,
  resolveItemModifiers,
} from '@/orders/application/order-pricing-helpers';
import type { HydratedCartLineInput } from '@/orders/domain/order-aggregate';
import type { OrderStateMachineCode } from '@/orders/domain/order-events';

// Pure read-only lookup adapter for Orders command pre-conditions, deduplication, and line hydration
export class OrderLookupAdapter {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  // Returns true when the brand has an active risk hold that freezes incoming orders
  async hasActiveOrderBlockingHold(brandId: string): Promise<boolean> {
    const hCols = BrandRiskHoldTable.cols;
    const holds = await this.uow.queryMany(
      sqlSelect(BrandRiskHoldTable)
        .select([
          hCols.status,
          hCols.holdScope,
        ])
        .whereEq(hCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return holds.some(
      (h) =>
        h.status !== 'RESOLVED_CLEARED' &&
        h.status !== 'ESCALATED_DEACTIVATED' &&
        (h.holdScope === 'NEW_ORDERS_AND_PAYOUTS' || h.holdScope === 'FULL_BRAND_FREEZE'),
    );
  }

  // Loads runtime branch operational status, channel capabilities, and cash credit limit
  async findBranchPolicy(branchId: string): Promise<BranchRuntimePolicy | null> {
    return loadBranchPolicy(this.uow, branchId);
  }

  // Hydrates storefront or in-store POS lines with branch menu overrides and modifiers
  async hydrateStorefrontLines(
    branch: BranchRuntimePolicy,
    items: readonly CartLineInput[],
  ): Promise<Result<HydratedCartLineInput[]>> {
    return hydrateOrderLines(this.uow, branch, items);
  }

  // Evaluates a storefront promo code against brand scope, active window, and minimum subtotal
  async evaluatePromo(
    brandId: string,
    promoCode: string | undefined,
    grossSubtotal: Decimal,
  ): Promise<
    Result<{
      readonly promoDiscount: Decimal;
      readonly allowLoyaltyEarn: boolean;
      readonly allowLoyaltyRedeem: boolean;
    }>
  > {
    return evaluatePromoCode({
      db: this.uow,
      brandId,
      promoCode,
      grossSubtotal,
      now: new Date(),
    });
  }

  // Checks if a branch-scoped clientOrderId / idempotencyKey was already persisted
  async findExistingOrderIdByKey(branchId: string, idempotencyKey: string): Promise<string | null> {
    const oCols = OrderTable.cols;
    const row = await this.uow.queryOne(
      sqlSelect(OrderTable)
        .select([
          oCols.id,
        ])
        .whereEq(oCols.branchId, branchId)
        .whereEq(oCols.idempotencyKey, idempotencyKey)
        .activeOnly()
        .take(1)
        .compile(),
    );
    return row?.id ?? null;
  }

  // Verifies that an authenticated customer exists and has not been soft-deleted
  async customerExists(userId: string): Promise<boolean> {
    const uCols = UserTable.cols;
    return this.uow.exists(
      sqlSelect(UserTable)
        .select([
          uCols.id,
        ])
        .whereEq(uCols.id, userId)
        .activeOnly()
        .compile(),
    );
  }

  // Computes total active cash/COD exposure for a branch against its receivable credit limit
  async getBranchActiveCashExposure(branchId: string): Promise<Decimal> {
    const oCols = OrderTable.cols;
    const rows = await this.uow.queryMany(
      sqlSelect(OrderTable)
        .select([
          oCols.totalAmount,
          oCols.paymentMethod,
        ])
        .whereEq(oCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    return rows
      .filter((r) => r.paymentMethod === 'CASH' || r.paymentMethod === 'COD')
      .reduce((acc, r) => acc.plus(new Decimal(r.totalAmount)), new Decimal(0));
  }

  // Loads minimal branch & currency metadata required for offline POS batch sync
  async findBranchAndCurrencyForPosSync(branchId: string): Promise<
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

  // Hydrates offline POS cart lines against active MenuItem and ItemModifier records
  async hydrateOfflinePosLines(
    brandId: string,
    items: readonly CartLineInput[],
  ): Promise<Result<HydratedCartLineInput[]>> {
    const mCols = CatalogItemTable.cols;
    const cCols = CategoryTable.cols;
    const out: HydratedCartLineInput[] = [];

    for (const item of items) {
      const mRow = await this.uow.queryOne(
        sqlSelect(CatalogItemTable).whereEq(mCols.id, item.catalogItemId).activeOnly().compile(),
      );
      if (!mRow) {
        return err(
          new DomainError('ITEM_NOT_FOUND', `Menu item ${item.catalogItemId} not found.`, 404),
        );
      }

      const cRow = await this.uow.queryOne(
        sqlSelect(CategoryTable)
          .select([
            cCols.brandId,
          ])
          .whereEq(cCols.id, mRow.categoryId)
          .activeOnly()
          .compile(),
      );
      if (cRow?.brandId !== brandId) {
        return err(
          new DomainError('TENANT_FORBIDDEN', 'Offline POS item belongs to another brand.', 403),
        );
      }

      const modsRes = await resolveItemModifiers(this.uow, item.catalogItemId, item.modifierIds);
      if (!modsRes.ok) return modsRes;

      out.push({
        lineId: crypto.randomUUID(),
        catalogItemId: mRow.id,
        itemName: mRow.name,
        quantity: item.quantity,
        unitPrice: new Decimal(mRow.basePrice),
        vatRatePercent: new Decimal(mRow.vatRate),
        allergenFlags: Array.from(mRow.allergenFlags ?? []),
        kdsTarget: mRow.kdsTarget as KdsRoutingTarget,
        modifiers: modsRes.value,
      });
    }

    return ok(out);
  }
}
