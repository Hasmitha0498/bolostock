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

/** Salon opening window for bookings, in minutes after local midnight (08:00 to 22:00, both included). */
export const SALON_OPENS_MINUTES = 8 * 60;
export const SALON_CLOSES_MINUTES = 22 * 60;

export type SalonTimeIssue =
  | "TIME_MISSING"
  | "TIME_INVALID"
  | "DAY_INVALID"
  | "TIME_OUTSIDE_HOURS"
  | "TIME_PASSED"
  /** No day was said and the time has already gone today. */
  | "DAY_MISSING";

export type SalonTimeResult = { ok: true; at: string } | { ok: false; code: SalonTimeIssue };

/**
 * Turns a spoken "HH:MM" (plus am/pm only when said) into minutes after local midnight,
 * with the same rules as `resolveSalonTime`: a bare 1 to 8 is afternoon or evening, and the
 * result must fall within opening hours.
 */
export function salonClockMinutes(spoken: { time: string | null; meridiem?: "AM" | "PM" | null }): { ok: true; minutes: number } | { ok: false; code: SalonTimeIssue } {
  if (!spoken.time) return { ok: false, code: "TIME_MISSING" };
  const match = /^(\d{1,2}):(\d{2})$/.exec(spoken.time);
  if (!match) return { ok: false, code: "TIME_INVALID" };
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return { ok: false, code: "TIME_INVALID" };

  if (hour >= 1 && hour <= 12) {
    if (spoken.meridiem === "PM") hour = hour === 12 ? 12 : hour + 12;
    else if (spoken.meridiem === "AM") hour = hour === 12 ? 0 : hour;
    else if (hour <= 8) hour += 12;
  }
  const minutes = hour * 60 + minute;
  if (minutes < SALON_OPENS_MINUTES || minutes > SALON_CLOSES_MINUTES) return { ok: false, code: "TIME_OUTSIDE_HOURS" };
  return { ok: true, minutes };
}

/**
 * Turns a spoken day and time into an exact instant in salon time (Asia/Kolkata).
 * - `day`: "TODAY", "TOMORROW", an ISO date (YYYY-MM-DD) or null when no day was said.
 * - `spoken.time`: "HH:MM" as heard; `spoken.meridiem` only when am or pm was said.
 * A bare hour from 1 to 8 is afternoon or evening (13:00 to 20:00); 9 to 12 is morning or noon.
 * The result must fall within opening hours and still be ahead of `now`. With no day,
 * today is assumed only if the time is still ahead; otherwise the day must be asked for.
 */
export function resolveSalonTime(
  day: string | null,
  spoken: { time: string | null; meridiem?: "AM" | "PM" | null },
  now: Date,
): SalonTimeResult {
  const clock = salonClockMinutes(spoken);
  if (!clock.ok) return clock;
  const minutes = clock.minutes;

  let dayStart: Date;
  if (day === null || day === "TODAY") dayStart = businessDayStart(now, 0);
  else if (day === "TOMORROW") dayStart = businessDayStart(now, 1);
  else {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return { ok: false, code: "DAY_INVALID" };
    dayStart = new Date(date.getTime() - IST_OFFSET_MS);
  }

  const at = addMinutes(dayStart, minutes);
  if (at.getTime() <= now.getTime()) return { ok: false, code: day === null ? "DAY_MISSING" : "TIME_PASSED" };
  return { ok: true, at: at.toISOString() };
}
