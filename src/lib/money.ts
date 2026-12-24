import Decimal from 'decimal.js';
import type { CurrencyCode } from '../types/procurement.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value: number | string | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  const normalized = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  try {
    const d = new Decimal(normalized);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

export function roundMoney(value: number | string | Decimal, decimals = 2): number {
  return toDecimal(value instanceof Decimal ? value.toString() : value)
    .toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function addMoney(...values: Array<number | string | Decimal | null | undefined>): number {
  const sum = values.reduce<Decimal>((acc, v) => {
    if (v instanceof Decimal) return acc.plus(v);
    return acc.plus(toDecimal(v));
  }, new Decimal(0));
  return roundMoney(sum);
}

export function subMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  const da = a instanceof Decimal ? a : toDecimal(a);
  const db = b instanceof Decimal ? b : toDecimal(b);
  return roundMoney(da.minus(db));
}

export function mulMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  const da = a instanceof Decimal ? a : toDecimal(a);
  const db = b instanceof Decimal ? b : toDecimal(b);
  return roundMoney(da.times(db));
}

export function divMoney(a: number | string | Decimal, b: number | string | Decimal, decimals = 4): number {
  const da = a instanceof Decimal ? a : toDecimal(a);
  const db = b instanceof Decimal ? b : toDecimal(b);
  if (db.isZero()) return 0;
  return da.dividedBy(db).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
}

export function pctChange(actual: number, reference: number): number {
  const dr = toDecimal(reference);
  if (dr.isZero()) {
    return toDecimal(actual).isZero() ? 0 : 100;
  }
  return toDecimal(actual)
    .minus(dr)
    .dividedBy(dr.abs())
    .times(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function absMoney(value: number | string | Decimal): number {
  const d = value instanceof Decimal ? value : toDecimal(value);
  return roundMoney(d.abs());
}

export function calcLineNet(
  quantity: number,
  unitPrice: number,
  discountPercent = 0,
  discountAmount?: number
): number {
  const gross = toDecimal(quantity).times(toDecimal(unitPrice));
  const disc =
    discountAmount !== undefined && discountAmount > 0
      ? toDecimal(discountAmount)
      : gross.times(toDecimal(discountPercent).dividedBy(100));
  return roundMoney(Decimal.max(0, gross.minus(disc)));
}

export function calcLineTax(netAmount: number, taxRate = 0, explicitTax?: number): number {
  if (explicitTax !== undefined && explicitTax !== null) {
    return roundMoney(explicitTax);
  }
  return roundMoney(toDecimal(netAmount).times(toDecimal(taxRate).dividedBy(100)));
}

export function calcLineTotal(
  quantity: number,
  unitPrice: number,
  discountPercent = 0,
  discountAmount?: number,
  taxRate = 0,
  explicitTax?: number
): { net: number; tax: number; total: number } {
  const net = calcLineNet(quantity, unitPrice, discountPercent, discountAmount);
  const tax = calcLineTax(net, taxRate, explicitTax);
  return {
    net,
    tax,
    total: addMoney(net, tax),
  };
}

const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
  SGD: 'en-SG',
};

export function formatCurrency(amount: number | null | undefined, currency: CurrencyCode = 'INR', compact = false): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const locale = CURRENCY_LOCALE[currency] ?? 'en-IN';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: compact ? 'compact' : 'standard',
    minimumFractionDigits: compact ? 0 : 2,
    maximumFractionDigits: compact ? 1 : 2,
  }).format(amount);
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}
