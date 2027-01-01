import * as crypto from 'node:crypto';
import {
  BranchCatalogOverrideTable,
  BrandBranchTable,
  BrandTable,
  CatalogItemTable,
  CategoryTable,
  type DbReader,
  ItemModifierTable,
  type KdsRoutingTarget,
  PromotionTable,
  sqlSelect,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import { formatMoney, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput } from '@/orders/application/cart-service';
import type { HydratedCartLineInput } from '@/orders/domain/order-aggregate';
import type {
  OrderChannel,
  OrderPaymentMode,
  OrderStateMachineCode,
} from '@/orders/domain/order-events';

export interface BranchRuntimePolicy {
  readonly id: string;
  readonly brandId: string;
  readonly currencyCode: string;
  readonly operationalStatus: string;
  readonly isActive: boolean;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly stateMachineCode: OrderStateMachineCode;
  readonly deliveryMode: string;
  readonly deliveryProviderCode: string | null;
  readonly postcodeSector: string;
  readonly paymentCapabilities: Record<string, string[]>;
  readonly maxReceivableCreditLimit: Decimal;
}

/**
 * Loads runtime operational status, channel flags, and payment capabilities for a branch.
 */
export async function loadBranchPolicy(
  db: DbReader,
  branchId: string,
): Promise<BranchRuntimePolicy | null> {
  const bCols = BrandBranchTable.cols;
  const q = sqlSelect(BrandBranchTable).whereEq(bCols.id, branchId).activeOnly().compile();
  const row = await db.queryOne(q);
  if (!row) return null;

  const rCols = BrandTable.cols;
  const brandRow = await db.queryOne(
    sqlSelect(BrandTable)
      .select([
        rCols.currencyCode,
      ])
      .whereEq(rCols.id, row.brandId)
      .activeOnly()
      .compile(),
  );
  if (!brandRow) return null;

  return {
    id: row.id,
    brandId: row.brandId,
    currencyCode: brandRow.currencyCode,
    operationalStatus: row.operationalStatus,
    isActive: row.isActive,
    supportsDineIn: row.supportsDineIn,
    supportsTakeaway: row.supportsTakeaway,
    supportsPlatformDelivery: row.supportsPlatformDelivery,
    stateMachineCode: row.stateMachineCode as OrderStateMachineCode,
    deliveryMode: row.deliveryMode,
    deliveryProviderCode: row.deliveryProviderCode,
    postcodeSector: row.postcodeSector,
    paymentCapabilities: (row.paymentCapabilities ?? {}) as Record<string, string[]>,
    maxReceivableCreditLimit: new Decimal(row.maxReceivableCreditLimit ?? '500.00'),
  };
}

/**
 * Validates that the branch is OPEN, supports the requested fulfillment channel,
 * and allows the selected payment method for that channel.
 */
export function validateChannelCapability(
  branch: BranchRuntimePolicy,
  orderSource: OrderChannel,
  paymentMethod: OrderPaymentMode,
): Result<void> {
  if (!branch.isActive || branch.operationalStatus !== 'OPEN') {
    return err(
      new DomainError(
        'BRANCH_NOT_ACCEPTING_ORDERS',
        `Branch is currently ${branch.operationalStatus} and cannot accept orders.`,
        409,
      ),
    );
  }

  if (orderSource === 'DINE_IN' && !branch.supportsDineIn) {
    return err(new DomainError('CHANNEL_DISABLED', 'Branch does not support dine-in orders.', 400));
  }
  if (orderSource === 'TAKEAWAY' && !branch.supportsTakeaway) {
    return err(
      new DomainError('CHANNEL_DISABLED', 'Branch does not support takeaway orders.', 400),
    );
  }
  if (orderSource === 'ONLINE_DELIVERY' && !branch.supportsPlatformDelivery) {
    return err(
      new DomainError('CHANNEL_DISABLED', 'Branch does not support platform delivery.', 400),
    );
  }

  const capKey = orderSource === 'ONLINE_DELIVERY' ? 'DELIVERY' : orderSource;
  const allowedModes = branch.paymentCapabilities[capKey] ?? [];
  if (allowedModes.length > 0 && !allowedModes.includes(paymentMethod)) {
    return err(
      new DomainError(
        'PAYMENT_MODE_UNSUPPORTED',
        `Payment mode ${paymentMethod} is not enabled for ${orderSource} on this branch.`,
        400,
      ),
    );
  }

  return ok(undefined);
}

/**
 * Authoritatively resolves active ItemModifier rows for a specific menu item.
 * Rejects any modifier ID that is soft-deleted or belongs to a different menu item.
 */
export async function resolveItemModifiers(
  db: DbReader,
  catalogItemId: string,
  modifierIds?: readonly string[],
): Promise<
  Result<
    {
      modifierId: string;
      name: string;
      extraPrice: Decimal;
    }[]
  >
> {
  if (!modifierIds || modifierIds.length === 0) return ok([]);
  const uniqueIds = Array.from(new Set(modifierIds));
  const modCols = ItemModifierTable.cols;
  const modQ = sqlSelect(ItemModifierTable)
    .select([
      modCols.id,
      modCols.name,
      modCols.extraPrice,
    ])
    .whereIn(modCols.id, uniqueIds)
    .whereEq(modCols.catalogItemId, catalogItemId)
    .activeOnly()
    .compile();
  const modRows = await db.queryMany(modQ);
  if (modRows.length !== uniqueIds.length) {
    return err(
      new DomainError(
        'INVALID_MODIFIER',
        `One or more modifiers do not belong to menu item ${catalogItemId}.`,
        400,
      ),
    );
  }
  return ok(
    modRows.map((m) => ({
      modifierId: m.id,
      name: m.name,
      extraPrice: new Decimal(m.extraPrice),
    })),
  );
}

async function hydrateSingleOrderLine(
  db: DbReader,
  branch: BranchRuntimePolicy,
  item: CartLineInput,
  overrideMap: Map<
    string,
    {
      catalogItemId: string;
      isIncluded: boolean;
      isAvailable: boolean;
      priceOverride: string | null;
    }
  >,
): Promise<Result<HydratedCartLineInput>> {
  const mCols = CatalogItemTable.cols;
  const cCols = CategoryTable.cols;

  const mQ = sqlSelect(CatalogItemTable)
    .whereEq(mCols.id, item.catalogItemId)
    .whereEq(mCols.isActive, true)
    .activeOnly()
    .compile();
  const menuRow = await db.queryOne(mQ);
  if (!menuRow) {
    return err(
      new DomainError('ITEM_NOT_FOUND', `Menu item ${item.catalogItemId} is unavailable.`, 404),
    );
  }
  const catQ = sqlSelect(CategoryTable)
    .select([
      cCols.brandId,
    ])
    .whereEq(cCols.id, menuRow.categoryId)
    .activeOnly()
    .compile();
  const catRow = await db.queryOne(catQ);
  if (catRow?.brandId !== branch.brandId) {
    return err(
      new DomainError(
        'TENANT_FORBIDDEN',
        `Menu item ${item.catalogItemId} does not belong to this brand.`,
        403,
      ),
    );
  }
  if (menuRow.branchId !== null && menuRow.branchId !== branch.id) {
    return err(
      new DomainError(
        'ITEM_BRANCH_RESTRICTED',
        `Menu item ${item.catalogItemId} is restricted to another branch.`,
        403,
      ),
    );
  }

  const ov = overrideMap.get(menuRow.id);
  if (ov && (!ov.isIncluded || !ov.isAvailable)) {
    return err(
      new DomainError(
        'ITEM_UNAVAILABLE_AT_BRANCH',
        `Menu item ${menuRow.name} is unavailable at this branch.`,
        400,
      ),
    );
  }

  const effectivePrice = new Decimal(ov?.priceOverride ?? menuRow.basePrice);
  const resolvedModsRes = await resolveItemModifiers(db, item.catalogItemId, item.modifierIds);
  if (!resolvedModsRes.ok) return resolvedModsRes;

  return ok({
    lineId: crypto.randomUUID(),
    catalogItemId: menuRow.id,
    itemName: menuRow.name,
    quantity: item.quantity,
    unitPrice: effectivePrice,
    vatRatePercent: new Decimal(menuRow.vatRate),
    allergenFlags: menuRow.allergenFlags ?? [],
    kdsTarget: menuRow.kdsTarget as KdsRoutingTarget,
    modifiers: resolvedModsRes.value,
  });
}

/**
 * Hydrates cart lines against authoritative DB menu prices, branch overrides, and modifiers.
 */
export async function hydrateOrderLines(
  db: DbReader,
  branch: BranchRuntimePolicy,
  items: readonly CartLineInput[],
): Promise<Result<HydratedCartLineInput[]>> {
  const oCols = BranchCatalogOverrideTable.cols;
  const overrideQ = sqlSelect(BranchCatalogOverrideTable)
    .select([
      oCols.catalogItemId,
      oCols.isIncluded,
      oCols.isAvailable,
      oCols.priceOverride,
    ])
    .whereEq(oCols.branchId, branch.id)
    .activeOnly()
    .compile();
  const overrides = await db.queryMany(overrideQ);
  const overrideMap = new Map(
    overrides.map((o) => [
      o.catalogItemId,
      o,
    ]),
  );

  const hydrated: HydratedCartLineInput[] = [];
  for (const item of items) {
    const lineRes = await hydrateSingleOrderLine(db, branch, item, overrideMap);
    if (!lineRes.ok) return lineRes;
    hydrated.push(lineRes.value);
  }
  return ok(hydrated);
}

/**
 * Evaluates a promo code against brand scope, active date window, day-of-week, and minimum spend.
 */
export async function evaluatePromoCode(params: {
  readonly db: DbReader;
  readonly brandId: string;
  readonly promoCode?: string;
  readonly grossSubtotal: Decimal;
  readonly now: Date;
}): Promise<
  Result<{
    readonly promoDiscount: Decimal;
    readonly allowLoyaltyEarn: boolean;
    readonly allowLoyaltyRedeem: boolean;
  }>
> {
  if (!params.promoCode?.trim()) {
    return ok({
      promoDiscount: new Decimal(0),
      allowLoyaltyEarn: true,
      allowLoyaltyRedeem: true,
    });
  }

  const pCols = PromotionTable.cols;
  const q = sqlSelect(PromotionTable)
    .whereEq(pCols.promoCode, params.promoCode.trim().toUpperCase())
    .activeOnly()
    .compile();
  const promo = await params.db.queryOne(q);
  if (!promo) {
    return err(new DomainError('INVALID_PROMO', 'Promotion code not found.', 404));
  }
  if (promo.brandId && promo.brandId !== params.brandId) {
    return err(new DomainError('INVALID_PROMO', 'Promotion does not apply to this brand.', 403));
  }
  if (params.now < new Date(promo.startDate) || params.now > new Date(promo.endDate)) {
    return err(new DomainError('PROMO_EXPIRED', 'Promotion code is outside active dates.', 400));
  }
  const dayOfWeek = params.now.getUTCDay();
  if (Array.isArray(promo.validDaysOfWeek) && !promo.validDaysOfWeek.includes(dayOfWeek)) {
    return err(new DomainError('PROMO_DAY_RESTRICTED', 'Promotion is not valid today.', 400));
  }
  const minSub = new Decimal(promo.minSubtotal);
  if (params.grossSubtotal.lt(minSub)) {
    return err(
      new DomainError(
        'PROMO_MIN_SUBTOTAL',
        `Minimum order subtotal of ${formatMoney(minSub)} required.`,
        400,
      ),
    );
  }

  const val = new Decimal(promo.discountValue);
  let discount =
    promo.discountType === 'PERCENTAGE' ? roundMoney(params.grossSubtotal.mul(val).div(100)) : val;
  if (promo.maxDiscount !== null) {
    discount = Decimal.min(discount, new Decimal(promo.maxDiscount));
  }
  return ok({
    promoDiscount: roundMoney(discount),
    allowLoyaltyEarn: promo.allowLoyaltyEarn,
    allowLoyaltyRedeem: promo.allowLoyaltyRedeem,
  });
}
