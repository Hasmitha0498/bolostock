/**
 * Business calendar helpers. Saluna Studio works in India Standard Time.
 * IST has no daylight saving, so a business day is always exactly 24 hours.
 */
export const BUSINESS_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC instant of 00:00 IST on the business day containing `at`. */
export function startOfBusinessDay(at: Date): Date {
  const shifted = at.getTime() + IST_OFFSET_MS;
  const dayStart = Math.floor(shifted / DAY_MS) * DAY_MS;
  return new Date(dayStart - IST_OFFSET_MS);
}

/** UTC instant of 00:00 IST, `days` business days after the day of `at` (negative for before). */
export function businessDayStart(at: Date, days: number): Date {
  return new Date(startOfBusinessDay(at).getTime() + days * DAY_MS);
}

/** YYYY-MM-DD of the business day containing `at`. */
export function businessDateKey(at: Date): string {
  const shifted = new Date(at.getTime() + IST_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

export function addMinutes(at: Date, minutes: number): Date {
  return new Date(at.getTime() + minutes * 60_000);
}

/** Exclusive end for "up to and including now" windows, so an entry saved at this instant counts. */
export function throughNow(now: Date): Date {
  return new Date(now.getTime() + 1);
}
