/**
 * Exact decimal arithmetic for quantities and money.
 * Inventory balances and rupee totals never use binary floating point.
 */
import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type DecimalValue = Decimal;

export const ZERO = new Decimal(0);

export function dec(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return ZERO;
  return new Decimal(value);
}

export function sum(values: Iterable<Decimal>): Decimal {
  let total = ZERO;
  for (const v of values) total = total.plus(v);
  return total;
}

/** Fixed-scale string suitable for a NUMERIC column. */
export function toDb(value: Decimal, scale = 3): string {
  return value.toFixed(scale);
}

/** Compact string for JSON payloads (no trailing zeros). */
export function toPlain(value: Decimal): string {
  return value.toDecimalPlaces(4).toString();
}

export function money(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
