import {
  BillingAddonPolicyTable,
  BillingDiscountPolicyTable,
  BillingPlanPolicyTable,
  BrandBranchTable,
  BrandPaymentCardTable,
  BrandRiskHoldTable,
  BrandSubscriptionTable,
  BrandTable,
  FinancialLedgerTable,
  OrderTable,
  RegionalLegalAgreementTable,
  sqlSelect,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { BrandPaymentCardState } from '@/billing/domain/brand-payment-card-aggregate';
import type { BrandRiskHoldState } from '@/billing/domain/brand-risk-hold-aggregate';
import type { BrandSubscriptionState } from '@/billing/domain/brand-subscription-aggregate';
import type { FinancialLedgerState } from '@/billing/domain/financial-ledger-aggregate';
import { formatMoney } from '@/core/domain/money';
import type {
  BillingCycle,
  BrandSubscriptionStatus,
  BrandType,
  RiskHoldCategory,
  RiskHoldScope,
  RiskHoldSeverity,
  RiskHoldStatus,
} from '@/core/domain/shared-types';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface RefundTargetOrderRecord {
  readonly id: string;
  readonly branchId: string;
  readonly totalAmount: string;
  readonly idempotencyKey: string | null;
}

export interface BrandSettlementLookupRecord {
  readonly id: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly isActiveOverride: boolean;
  readonly isPayoutHeld: boolean;
  readonly unsettledPayable: string;
}

export interface BrandSubscriptionTermsLookup {
  readonly subscriptionId: string | null;
  readonly commissionRatePercent: Decimal;
  readonly freeTurnoverShieldAmount: Decimal;
  readonly settledTurnoverUsed: Decimal;
}

interface UnsettledLedgerRow {
  readonly orderId: string | null;
  readonly accountCode: string;
  readonly creditAmount: string;
  readonly debitAmount: string;
}

interface LedgerAccumulator {
  payable: Decimal;
  cashReceivable: Decimal;
  readonly settledOrderIds: Set<string>;
  readonly refundedByOrderId: Record<string, string>;
}

// Pure read-only lookup & v0 ledger baseline adapter for Billing commands and services
export class BillingLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  // Folds a single unsettled FinancialLedger row into running merchant balances
  private accumulateLedgerRow(acc: LedgerAccumulator, row: UnsettledLedgerRow): void {
    const credit = new Decimal(row.creditAmount);
    const debit = new Decimal(row.debitAmount);

    if (row.accountCode === 'MERCHANT_PAYABLE') {
      acc.payable = acc.payable.plus(credit).minus(debit);
      if (row.orderId && credit.gt(0)) {
        acc.settledOrderIds.add(row.orderId);
      }
      if (row.orderId && debit.gt(0)) {
        const prev = new Decimal(acc.refundedByOrderId[row.orderId] ?? '0.00');
        acc.refundedByOrderId[row.orderId] = formatMoney(prev.plus(debit));
      }
      return;
    }

    if (row.accountCode === 'MERCHANT_CASH_RECEIVABLE') {
      acc.cashReceivable = acc.cashReceivable.plus(debit).minus(credit);
      if (row.orderId && debit.gt(0)) {
        acc.settledOrderIds.add(row.orderId);
      }
    }
  }

  // Loads v0 baseline ledger balances and per-order refunded totals from unsettled FinancialLedger rows
  async loadLedgerBaseline(brandId: string): Promise<FinancialLedgerState> {
    const fCols = FinancialLedgerTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(FinancialLedgerTable)
        .select([
          fCols.orderId,
          fCols.accountCode,
          fCols.creditAmount,
          fCols.debitAmount,
        ])
        .whereEq(fCols.brandId, brandId)
        .whereNull(fCols.settlementId)
        .activeOnly()
        .compile(),
    );

    const acc: LedgerAccumulator = {
      payable: new Decimal(0),
      cashReceivable: new Decimal(0),
      settledOrderIds: new Set<string>(),
      refundedByOrderId: {},
    };

    for (const row of rows) {
      this.accumulateLedgerRow(acc, row);
    }

    return {
      brandId,
      merchantPayable: formatMoney(acc.payable),
      cashCommissionReceivable: formatMoney(acc.cashReceivable),
      settledOrderIds: Array.from(acc.settledOrderIds),
      refundedByOrderId: acc.refundedByOrderId,
    };
  }

  // Loads minimal order fields required to validate and execute a gateway refund
  async findOrderForRefund(orderId: string): Promise<RefundTargetOrderRecord | null> {
    const oCols = OrderTable.cols;
    return this.readRepo.findOne(
      sqlSelect(OrderTable)
        .select([
          oCols.id,
          oCols.branchId,
          oCols.totalAmount,
          oCols.idempotencyKey,
        ])
        .whereEq(oCols.id, orderId)
        .activeOnly()
        .compile(),
    );
  }

  // Resolves owning brandId for a branch when request.brandId is absent
  async findBrandIdByBranch(branchId: string): Promise<string | null> {
    const bCols = BrandBranchTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    return row?.brandId ?? null;
  }

  // Computes cumulative refunded amount across all FinancialLedger entries for an order
  async getRefundedAmountForOrder(orderId: string): Promise<string> {
    const fCols = FinancialLedgerTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(FinancialLedgerTable)
        .select([
          fCols.debitAmount,
        ])
        .whereEq(fCols.orderId, orderId)
        .whereEq(fCols.accountCode, 'MERCHANT_PAYABLE')
        .activeOnly()
        .compile(),
    );
    const total = rows.reduce((acc, r) => acc.plus(new Decimal(r.debitAmount)), new Decimal(0));
    return formatMoney(total);
  }

  private async brandHasClaimedFreeShield(brandId: string, countryCode?: string): Promise<boolean> {
    const sCols = BrandSubscriptionTable.cols;
    const query = sqlSelect(BrandSubscriptionTable)
      .select([
        sCols.id,
        sCols.lockedFreeTurnoverShieldAmount,
      ])
      .whereEq(sCols.brandId, brandId)
      .activeOnly();
    if (countryCode) {
      query.whereEq(sCols.countryCode, countryCode);
    }
    const priorSub = await this.readRepo.findOne(query.compile());
    return Boolean(priorSub && Number.parseFloat(priorSub.lockedFreeTurnoverShieldAmount) > 0);
  }

  private async findDuplicateShieldByAddress(
    brandId: string,
    countryCode: string,
    postcodeSector: string,
    streetAddress: string,
  ): Promise<string | null> {
    const bCols = BrandBranchTable.cols;
    const cleanPostcode = postcodeSector.trim().toUpperCase();
    const cleanStreet = streetAddress.trim().toLowerCase();
    const branches = await this.readRepo.findMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
          bCols.streetAddress,
        ])
        .whereEq(bCols.postcodeSector, cleanPostcode)
        .activeOnly()
        .compile(),
    );
    const matchingBrandIds = Array.from(
      new Set(
        branches
          .filter(
            (br) => br.brandId !== brandId && br.streetAddress.trim().toLowerCase() === cleanStreet,
          )
          .map((br) => br.brandId),
      ),
    );
    if (matchingBrandIds.length === 0) return null;

    const sCols = BrandSubscriptionTable.cols;
    const priorSubs = await this.readRepo.findMany(
      sqlSelect(BrandSubscriptionTable)
        .select([
          sCols.brandId,
          sCols.lockedFreeTurnoverShieldAmount,
        ])
        .whereIn(sCols.brandId, matchingBrandIds)
        .whereEq(sCols.countryCode, countryCode)
        .activeOnly()
        .compile(),
    );
    const claimed = priorSubs.find(
      (sub) => Number.parseFloat(sub.lockedFreeTurnoverShieldAmount) > 0,
    );
    if (claimed) {
      return `Duplicate physical address (${cleanPostcode}, ${streetAddress.trim()}) already claimed free shield on brand ${claimed.brandId}`;
    }
    return null;
  }

  private async findDuplicateShieldByPayoutAccount(
    brandId: string,
    payoutAccountId: string | null,
  ): Promise<string | null> {
    const cleanPayout = payoutAccountId?.trim();
    if (!cleanPayout) return null;
    const rCols = BrandTable.cols;
    const brands = await this.readRepo.findMany(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.payoutAccountId, cleanPayout)
        .activeOnly()
        .compile(),
    );
    for (const other of brands) {
      if (other.id !== brandId && (await this.brandHasClaimedFreeShield(other.id))) {
        return `Duplicate payoutAccountId (${cleanPayout}) already claimed free shield on brand ${other.id}`;
      }
    }
    return null;
  }

  // Checks if another brand already claimed a free turnover shield at the same street address or payout account
  async isDuplicateFreeShieldClaim(params: {
    readonly brandId: string;
    readonly countryCode: string;
    readonly postcodeSector: string;
    readonly streetAddress: string;
    readonly payoutAccountId: string | null;
  }): Promise<string | null> {
    const addrMatch = await this.findDuplicateShieldByAddress(
      params.brandId,
      params.countryCode.trim().toUpperCase(),
      params.postcodeSector,
      params.streetAddress,
    );
    if (addrMatch) return addrMatch;
    return this.findDuplicateShieldByPayoutAccount(params.brandId, params.payoutAccountId);
  }

  // Loads brand active override, payout hold status, and unsettled payable balance
  async findBrandForSettlement(brandId: string): Promise<BrandSettlementLookupRecord | null> {
    const rCols = BrandTable.cols;
    const brand = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.countryCode,
          rCols.currencyCode,
          rCols.isActiveOverride,
          rCols.isPayoutHeld,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
    if (!brand) return null;

    const ledger = await this.loadLedgerBaseline(brandId);
    return {
      id: brand.id,
      countryCode: brand.countryCode,
      currencyCode: brand.currencyCode,
      isActiveOverride: brand.isActiveOverride,
      isPayoutHeld: brand.isPayoutHeld,
      unsettledPayable: ledger.merchantPayable,
    };
  }

  // Loads locked subscription commission rate and free turnover shield terms for a brand
  async getBrandSubscriptionTerms(brandId: string): Promise<BrandSubscriptionTermsLookup> {
    const sCols = BrandSubscriptionTable.cols;
    const sub = await this.readRepo.findOne(
      sqlSelect(BrandSubscriptionTable)
        .select([
          sCols.id,
          sCols.lockedCommissionRatePercent,
          sCols.lockedFreeTurnoverShieldAmount,
          sCols.settledTurnoverUsed,
        ])
        .whereEq(sCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    if (!sub) {
      return {
        subscriptionId: null,
        commissionRatePercent: new Decimal('15.00'),
        freeTurnoverShieldAmount: new Decimal('0.00'),
        settledTurnoverUsed: new Decimal('0.00'),
      };
    }
    return {
      subscriptionId: sub.id,
      commissionRatePercent: new Decimal(sub.lockedCommissionRatePercent),
      freeTurnoverShieldAmount: new Decimal(sub.lockedFreeTurnoverShieldAmount),
      settledTurnoverUsed: new Decimal(sub.settledTurnoverUsed),
    };
  }

  // Finds a regional billing plan policy by ID
  async findBillingPlanById(planId: string) {
    const pCols = BillingPlanPolicyTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BillingPlanPolicyTable).whereEq(pCols.id, planId).activeOnly().compile(),
    );
  }

  // Finds the active regional Best-Discount-Wins policy for a country
  async findActiveDiscountPolicy(countryCode: string) {
    const dCols = BillingDiscountPolicyTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BillingDiscountPolicyTable)
        .whereEq(dCols.countryCode, countryCode.trim().toUpperCase())
        .whereEq(dCols.isActive, true)
        .activeOnly()
        .compile(),
    );
  }

  // Finds an active regional add-on pricing policy by country and module key
  async findAddonPolicy(countryCode: string, moduleKey: string) {
    const aCols = BillingAddonPolicyTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BillingAddonPolicyTable)
        .whereEq(aCols.countryCode, countryCode.trim().toUpperCase())
        .whereEq(aCols.moduleKey, moduleKey.trim().toUpperCase())
        .whereEq(aCols.isActive, true)
        .activeOnly()
        .compile(),
    );
  }

  // Loads brand subscription state snapshot for custom quote or statutory notice commands
  async findBrandSubscriptionBaseline(brandId: string): Promise<BrandSubscriptionState | null> {
    const sCols = BrandSubscriptionTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandSubscriptionTable).whereEq(sCols.brandId, brandId).activeOnly().compile(),
    );
    if (!row) return null;
    return {
      id: row.id,
      brandId: row.brandId,
      planId: row.planId,
      planCode: row.planCode,
      countryCode: row.countryCode,
      currencyCode: row.currencyCode,
      brandType: row.brandType as BrandType,
      billingCycle: row.billingCycle as BillingCycle,
      lockedMonthlyBaseFee: row.lockedMonthlyBaseFee,
      lockedCommissionRatePercent: row.lockedCommissionRatePercent,
      lockedFreeTurnoverShieldAmount: row.lockedFreeTurnoverShieldAmount,
      settledTurnoverUsed: row.settledTurnoverUsed,
      lockedDiscountPercent: row.lockedDiscountPercent,
      promoEndsAt: row.promoEndsAt ? new Date(row.promoEndsAt).toISOString() : null,
      commitmentEndsAt: new Date(row.commitmentEndsAt).toISOString(),
      subscriptionStatus: row.subscriptionStatus as BrandSubscriptionStatus,
      noticeEffectiveAt: row.noticeEffectiveAt
        ? new Date(row.noticeEffectiveAt).toISOString()
        : null,
    };
  }

  // Resolves statutory notice & payout hold maximum days from active regional legal agreement
  async findRegionalNoticeDays(countryCode: string): Promise<{
    readonly feeChangeNoticeDays: number;
    readonly deactivationNoticeDays: number;
    readonly payoutHoldMaxDays: number;
  }> {
    const lCols = RegionalLegalAgreementTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(RegionalLegalAgreementTable)
        .select([
          lCols.feeChangeNoticeDays,
          lCols.deactivationNoticeDays,
          lCols.payoutHoldMaxDays,
        ])
        .whereEq(lCols.countryCode, countryCode.trim().toUpperCase())
        .whereEq(lCols.agreementType, 'MERCHANT_SERVICE_AGREEMENT')
        .whereEq(lCols.isActive, true)
        .activeOnly()
        .orderBy(lCols.effectiveFrom, 'DESC')
        .compile(),
    );
    return {
      feeChangeNoticeDays: row?.feeChangeNoticeDays ?? 30,
      deactivationNoticeDays: row?.deactivationNoticeDays ?? 14,
      payoutHoldMaxDays: row?.payoutHoldMaxDays ?? 15,
    };
  }

  // Counts currently open risk holds on a brand
  async countActiveRiskHolds(brandId: string): Promise<number> {
    const hCols = BrandRiskHoldTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(BrandRiskHoldTable)
        .select([
          hCols.id,
          hCols.status,
        ])
        .whereEq(hCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return rows.filter(
      (r) => r.status !== 'RESOLVED_CLEARED' && r.status !== 'ESCALATED_DEACTIVATED',
    ).length;
  }

  // Counts active saved cards for a brand
  async countActivePaymentCards(brandId: string): Promise<number> {
    const cCols = BrandPaymentCardTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(BrandPaymentCardTable)
        .select([
          cCols.id,
        ])
        .whereEq(cCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return rows.length;
  }

  // Loads saved payment card baseline snapshot for aggregate rehydration
  async findBrandCardBaseline(
    brandId: string,
    cardId: string,
  ): Promise<BrandPaymentCardState | null> {
    const cCols = BrandPaymentCardTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandPaymentCardTable)
        .whereEq(cCols.id, cardId)
        .whereEq(cCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;
    return {
      id: row.id,
      brandId: row.brandId,
      gatewayCode: row.gatewayCode,
      cardBrand: row.cardBrand,
      last4: row.last4,
      expiryMonth: row.expiryMonth,
      expiryYear: row.expiryYear,
      holderName: row.holderName,
      billingPostcode: row.billingPostcode,
      billingCountryCode: row.billingCountryCode,
      isPrimary: row.isPrimary,
      isDeleted: false,
    };
  }

  // Loads brand risk hold snapshot by ID for resolution or escalation
  async findRiskHoldBaseline(holdId: string): Promise<BrandRiskHoldState | null> {
    const hCols = BrandRiskHoldTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandRiskHoldTable).whereEq(hCols.id, holdId).activeOnly().compile(),
    );
    if (!row) return null;
    return {
      id: row.id,
      brandId: row.brandId,
      caseReference: row.caseReference,
      caseCategory: row.caseCategory as RiskHoldCategory,
      severity: row.severity as RiskHoldSeverity,
      holdScope: row.holdScope as RiskHoldScope,
      status: row.status as RiskHoldStatus,
      title: row.title,
      merchantVisibleReason: row.merchantVisibleReason,
      heldAmountAtStart: row.heldAmountAtStart,
      currencyCode: row.currencyCode,
      holdStartedAt: new Date(row.holdStartedAt).toISOString(),
      holdExpiresAt: new Date(row.holdExpiresAt).toISOString(),
    };
  }
}
