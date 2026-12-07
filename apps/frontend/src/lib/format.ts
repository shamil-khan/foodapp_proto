export function formatPrice(value: unknown, currencyCode?: string | null): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  const safeValue = Number.isNaN(numeric) ? 0 : numeric;
  const cleanCurrency = currencyCode?.trim().toUpperCase();

  if (cleanCurrency && /^[A-Z]{3}$/.test(cleanCurrency)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: cleanCurrency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(safeValue);
    } catch {
      return `${cleanCurrency} ${safeValue.toFixed(2)}`;
    }
  }

  return safeValue.toFixed(2);
}
