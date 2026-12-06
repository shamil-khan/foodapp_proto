import Decimal from 'decimal.js';
import {
  allocateLineVatWithRemainder,
  type LineVatAllocation,
  type LineVatInput,
  roundMoney,
} from '@/core/domain/money';

export interface TaxBreakdown {
  readonly lines: readonly LineVatAllocation[];
  readonly totalNet: Decimal;
  readonly totalVat: Decimal;
  readonly totalGross: Decimal;
}

export interface VatCalculationStrategy {
  readonly code: string;
  calculateOrderVat(lines: readonly LineVatInput[]): TaxBreakdown;
  calculateCommissionVat(commissionNet: Decimal): Decimal;
}

/**
 * Sample Disclosed Agent VAT Strategy (e.g., 20% standard / 0% zero-rated):
 * - Food lines carry item-specific VAT rates (rates vary per country/jurisdiction).
 * - Platform commission invoices carry standard commission VAT.
 */
export class StandardVatStrategy implements VatCalculationStrategy {
  public readonly code = 'STANDARD_VAT_20';
  private static readonly COMMISSION_VAT_RATE = new Decimal('0.20');

  calculateOrderVat(lines: readonly LineVatInput[]): TaxBreakdown {
    const allocated = allocateLineVatWithRemainder(lines);
    return {
      lines: allocated.lines,
      totalNet: allocated.totalNet,
      totalVat: allocated.totalVat,
      totalGross: allocated.totalGross,
    };
  }

  calculateCommissionVat(commissionNet: Decimal): Decimal {
    return roundMoney(commissionNet.mul(StandardVatStrategy.COMMISSION_VAT_RATE));
  }
}
