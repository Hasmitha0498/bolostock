/**
 * Display formatting shared by server and client components.
 * Inputs are decimal strings from the server; formatting never feeds back into calculations.
 */
import { BUSINESS_TIME_ZONE } from "./time";

const UNIT_LABELS: Record<string, { one: string; many: string; spaced: boolean }> = {
  g: { one: "g", many: "g", spaced: true },
  kg: { one: "kg", many: "kg", spaced: true },
  ml: { one: "ml", many: "ml", spaced: true },
  l: { one: "litre", many: "litres", spaced: true },
  bottle: { one: "bottle", many: "bottles", spaced: true },
  sheet: { one: "sheet", many: "sheets", spaced: true },
  tube: { one: "tube", many: "tubes", spaced: true },
  tin: { one: "tin", many: "tins", spaced: true },
  tub: { one: "tub", many: "tubs", spaced: true },
  pack: { one: "pack", many: "packs", spaced: true },
};

export function formatNumber(value: string | number, maxFractionDigits = 2): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: maxFractionDigits }).format(n);
}

export function unitLabel(unit: string, quantity: string | number = 2): string {
  const label = UNIT_LABELS[unit];
  if (!label) return unit;
  return Number(quantity) === 1 ? label.one : label.many;
}

export function formatQty(value: string | number, unit: string): string {
  return `${formatNumber(value)} ${unitLabel(unit, value)}`;
}

export function formatRupees(value: string | number): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return `₹${value}`;
  const hasPaise = Math.round(Math.abs(n) * 100) % 100 !== 0;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
  return `${n < 0 ? "-" : ""}₹${formatted}`;
}

export function formatUnitCost(cost: string | null, unit: string): string {
  if (cost === null) return "Cost not set";
  return `${formatRupees(cost)} per ${unitLabel(unit, 1)}`;
}

export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function formatTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", { timeZone: BUSINESS_TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(d);
}

export function formatDay(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: BUSINESS_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
}

/** "Wed 2 Dec", in salon time. */
export function formatBookingDay(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-GB", { timeZone: BUSINESS_TIME_ZONE, weekday: "short", day: "numeric", month: "short" }).format(d);
}

/** "2:00 PM", in salon time. */
export function formatClock(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  // Some ICU versions put a narrow no-break space before AM/PM; keep one plain form everywhere.
  return new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(d).replace(/\u202f/g, " ");
}

export function formatWeekdayShort(dateKey: string): string {
  // dateKey is YYYY-MM-DD in business time; noon UTC keeps the weekday stable.
  const d = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(d);
}

export function formatDateKey(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

export function relativeDayLabel(iso: string, now = new Date()): string {
  const key = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(d);
  const target = key(new Date(iso));
  const today = key(now);
  const yesterday = key(new Date(now.getTime() - 86_400_000));
  if (target === today) return "Today";
  if (target === yesterday) return "Yesterday";
  return formatDay(iso);
}
