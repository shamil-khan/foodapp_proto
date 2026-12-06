import Decimal from 'decimal.js';

// Configure global decimal.js precision & accounting ROUND_HALF_UP standard
Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MoneyInput = Decimal.Value;

export function money(value: MoneyInput): Decimal {
  return new Decimal(value);
}

export function roundMoney(value: MoneyInput): Decimal {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function formatMoney(value: MoneyInput): string {
  return roundMoney(value).toFixed(2);
}

export interface LineVatInput {
  readonly lineId: string;
  readonly netAmount: MoneyInput;
  readonly vatRatePercent: MoneyInput;
}

export interface LineVatAllocation {
  readonly lineId: string;
  readonly netAmount: Decimal;
  readonly vatAmount: Decimal;
  readonly grossAmount: Decimal;
}

/**
 * Computes line-by-line VAT and deterministically allocates any minor-unit (0.01)
 * rounding remainder to the largest net line item so sum(lineVat) === round(sum(unroundedVat)).
 */
export function allocateLineVatWithRemainder(lines: readonly LineVatInput[]): {
  readonly lines: LineVatAllocation[];
  readonly totalNet: Decimal;
  readonly totalVat: Decimal;
  readonly totalGross: Decimal;
} {
  if (lines.length === 0) {
    const zero = roundMoney(0);
    return {
      lines: [],
      totalNet: zero,
      totalVat: zero,
      totalGross: zero,
    };
  }

  let unroundedVatSum = new Decimal(0);
  let roundedVatSum = new Decimal(0);
  let largestIdx = 0;

  const computed = lines.map((line, idx) => {
    const net = roundMoney(line.netAmount);
    const largestNet = roundMoney(lines[largestIdx]?.netAmount ?? 0);
    if (net.gt(largestNet)) {
      largestIdx = idx;
    }
    const rate = new Decimal(line.vatRatePercent).div(100);
    const rawVat = net.mul(rate);
    const roundedVat = roundMoney(rawVat);

    unroundedVatSum = unroundedVatSum.plus(rawVat);
    roundedVatSum = roundedVatSum.plus(roundedVat);

    return {
      lineId: line.lineId,
      netAmount: net,
      vatAmount: roundedVat,
      grossAmount: net.plus(roundedVat),
    };
  });

  const targetVat = roundMoney(unroundedVatSum);
  const pennyDiff = targetVat.minus(roundedVatSum);

  if (!pennyDiff.isZero() && computed[largestIdx]) {
    const target = computed[largestIdx];
    const adjustedVat = roundMoney(target.vatAmount.plus(pennyDiff));
    computed[largestIdx] = {
      ...target,
      vatAmount: adjustedVat,
      grossAmount: target.netAmount.plus(adjustedVat),
    };
  }

  const totalNet = roundMoney(computed.reduce((acc, l) => acc.plus(l.netAmount), new Decimal(0)));
  const totalVat = roundMoney(computed.reduce((acc, l) => acc.plus(l.vatAmount), new Decimal(0)));
  const totalGross = roundMoney(totalNet.plus(totalVat));

  return {
    lines: computed,
    totalNet,
    totalVat,
    totalGross,
  };
}
