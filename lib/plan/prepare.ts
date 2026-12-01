import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db, DbLike } from "@/lib/db/client";
import { RequestError } from "@/lib/api/http";
import { formatBookingDay, formatClock } from "@/lib/format";
import { loadCatalog, type CatalogProduct } from "@/lib/ledger/catalog";
import { DRAFT_TTL_MINUTES, convertToBase, normalizeServiceReference, parseQuantity, resolveProduct } from "@/lib/ledger/prepare";
import type { DraftIssue, ProductOption } from "@/lib/ledger/types";
import { businessDateKey, businessDayStart, resolveSalonTime, salonClockMinutes, startOfBusinessDay, type SalonTimeIssue } from "@/lib/time";
import {
  bookingDraftInputSchema,
  cancelDraftInputSchema,
  recipeDraftInputSchema,
  type BookingDraftInput,
  type CancelDraftInput,
  type PlanAppointment,
  type PlanDraft,
  type PlanDraftInput,
  type RecipeDraftInput,
  type RecipeLinePreview,
} from "./types";

/**
 * Validates spoken plan changes (book or cancel appointments, set a recipe) and stores them as
 * drafts for review, like `validateInput()` does for stock entries. Never changes the plan.
 */

type Preview = Omit<PlanDraft, "draftId" | "expiresAt">;

/** Spoken count did not match the number of times (reported by the voice package's guards). */
export const VOICE_COUNT_MISMATCH = "BOOKING_COUNT_MISMATCH";

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

const capitalise = (text: string) => text[0].toUpperCase() + text.slice(1);

function typeWords(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bcolor\b/g, "colour")
    .replace(/\b(services?|appointments?|bookings?|sessions?)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The salon's own service type for spoken words: exact (any case), else the same words without "service". Never guesses. */
export function matchServiceType(known: string[], spoken: string | null | undefined): string | null {
  const raw = spoken?.trim();
  if (!raw) return null;
  const exact = known.find((k) => k.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const words = typeWords(raw);
  if (!words) return null;
  const same = known.filter((k) => typeWords(k) === words);
  return same.length === 1 ? same[0] : null;
}

/** Service types the salon has material estimates for: the only ones that can be booked. */
export async function knownServiceTypes(db: DbLike, sessionId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ serviceType: s.serviceMaterialRequirements.serviceType })
    .from(s.serviceMaterialRequirements)
    .where(eq(s.serviceMaterialRequirements.sessionId, sessionId));
  return rows.map((r) => r.serviceType).sort();
}

function voiceWarnings(input: { voiceIssues?: Array<{ code: string; field?: string; message: string }> }): DraftIssue[] {
  return (input.voiceIssues ?? []).map((vi) =>
    // A count that doesn't match the times spoken must be fixed, never saved as heard.
    vi.code === VOICE_COUNT_MISMATCH
      ? { code: "COUNT_MISMATCH", severity: "error", field: "bookings", message: vi.message }
      : { code: `VOICE_${vi.code}`, severity: "warning", field: vi.field, message: vi.message },
  );
}

function timeIssueMessage(code: SalonTimeIssue, label: string, spoken: string | null): string {
  const heard = spoken?.trim() ? `"${spoken.trim()}"` : "That time";
  switch (code) {
    case "TIME_MISSING":
      return `What time is ${label}?`;
    case "TIME_INVALID":
      return `We couldn't understand the time for ${label}. Please say it again.`;
    case "DAY_INVALID":
      return `We couldn't understand the day for ${label}. Please say it again.`;
    case "TIME_OUTSIDE_HOURS":
      return `${heard} is outside opening hours (8:00 AM to 10:00 PM). Please choose another time.`;
    case "TIME_PASSED":
      return `${capitalise(label)} would be in the past. Please choose a later time.`;
    case "DAY_MISSING":
      return `${heard} has already passed today. Which day is ${label}?`;
  }
}

/**
 * Checks resolved appointments against the live plan: the service type must have estimates,
 * and the same type can't already be booked at the same time. Used when preparing and again
 * inside the commit transaction.
 */
export async function bookingConflicts(db: DbLike, sessionId: string, appointments: PlanAppointment[], known?: string[]): Promise<DraftIssue[]> {
  const types = known ?? (await knownServiceTypes(db, sessionId));
  const issues: DraftIssue[] = [];
  const timed = appointments.filter((a) => a.at && types.includes(a.serviceType));
  for (const a of appointments) {
    if (!a.serviceType.trim()) {
      issues.push({ code: "SERVICE_TYPE_MISSING", severity: "error", field: "serviceType", lineIndex: a.index, message: "Which service is this booking for?" });
    } else if (!types.includes(a.serviceType)) {
      issues.push({
        code: "SERVICE_TYPE_UNKNOWN",
        severity: "error",
        field: "serviceType",
        lineIndex: a.index,
        message: `We don't know what ${a.serviceType.toLowerCase()} usually uses. Add what this service usually uses before booking it.`,
      });
    }
  }
  if (!timed.length) return issues;
  const existing = await db
    .select({ serviceType: s.services.serviceType, scheduledAt: s.services.scheduledAt, reference: s.services.reference })
    .from(s.services)
    .where(
      and(
        eq(s.services.sessionId, sessionId),
        eq(s.services.status, "BOOKED"),
        inArray(
          s.services.scheduledAt,
          timed.map((a) => new Date(a.at!)),
        ),
      ),
    );
  const seen = new Set<string>();
  for (const a of timed) {
    const when = `${formatClock(a.at!)} on ${formatBookingDay(a.at!)}`;
    const key = `${a.serviceType.toLowerCase()}|${new Date(a.at!).getTime()}`;
    const booked = existing.find((e) => e.serviceType?.toLowerCase() === a.serviceType.toLowerCase() && e.scheduledAt?.getTime() === new Date(a.at!).getTime());
    if (booked) {
      issues.push({
        code: "BOOKING_DUPLICATE",
        severity: "error",
        field: "time",
        lineIndex: a.index,
        message: `${a.serviceType} is already booked at ${when} (service ${booked.reference}).`,
      });
    } else if (seen.has(key)) {
      issues.push({ code: "BOOKING_DUPLICATE", severity: "error", field: "time", lineIndex: a.index, message: `${a.serviceType} at ${when} is listed twice.` });
    }
    seen.add(key);
  }
  return issues;
}

export async function validateBooking(db: DbLike, sessionId: string, input: BookingDraftInput, now = new Date()): Promise<Preview> {
  const issues = voiceWarnings(input);
  const known = await knownServiceTypes(db, sessionId);
  if (input.bookings.length === 0) {
    issues.push({ code: "BOOKINGS_MISSING", severity: "error", field: "bookings", message: "Which service, and at what time?" });
  }
  const many = input.bookings.length > 1;
  const appointments: PlanAppointment[] = input.bookings.map((b, index) => {
    const label = many ? `the ${ORDINALS[index] ?? `number ${index + 1}`} booking` : "this booking";
    const resolved = resolveSalonTime(b.day ?? null, { time: b.time ?? null, meridiem: b.meridiem ?? null }, now);
    if (!resolved.ok) {
      issues.push({ code: resolved.code, severity: "error", field: "time", lineIndex: index, message: timeIssueMessage(resolved.code, label, b.spokenTime ?? b.time ?? null) });
    }
    return {
      index,
      serviceType: bookingServiceType(known, b.serviceType) ?? (b.serviceType.trim() ? b.serviceType : (serviceFromTranscript(known, input.transcript) ?? "")),
      at: resolved.ok ? resolved.at : null,
      spokenTime: b.spokenTime ?? null,
      reference: null,
    };
  });
  issues.push(...(await bookingConflicts(db, sessionId, appointments, known)));
  return {
    kind: "BOOK",
    status: issues.some((i) => i.severity === "error") ? "NEEDS_CLARIFICATION" : "READY",
    source: input.source,
    transcript: input.transcript ?? null,
    appointments,
    issues,
  };
}

const minutesOfDay = (at: Date) => Math.round((at.getTime() - startOfBusinessDay(at).getTime()) / 60_000);

function dayKey(day: string, now: Date): string | null {
  if (day === "TODAY") return businessDateKey(now);
  if (day === "TOMORROW") return businessDateKey(businessDayStart(now, 1));
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export async function validateCancel(db: DbLike, sessionId: string, input: CancelDraftInput, now = new Date()): Promise<Preview> {
  const issues = voiceWarnings(input);
  const c = input.cancel;
  const reference = c.reference?.trim() || null;
  const preview = (appointments: PlanAppointment[]): Preview => ({
    kind: "CANCEL_BOOKING",
    status: issues.some((i) => i.severity === "error") ? "NEEDS_CLARIFICATION" : "READY",
    source: input.source,
    transcript: input.transcript ?? null,
    appointments,
    issues,
  });

  if (!reference && !c.time && !c.serviceType?.trim()) {
    issues.push({ code: "CANCEL_TARGET_MISSING", severity: "error", field: "cancel", message: "Which appointment should we cancel? Say its time or service number." });
    return preview([]);
  }

  // A named service can be cancelled whenever it is; otherwise only upcoming appointments match.
  let rows = await db
    .select({ reference: s.services.reference, serviceType: s.services.serviceType, scheduledAt: s.services.scheduledAt })
    .from(s.services)
    .where(and(eq(s.services.sessionId, sessionId), eq(s.services.status, "BOOKED"), reference ? undefined : gt(s.services.scheduledAt, now)))
    .orderBy(s.services.scheduledAt);
  const wanted: string[] = [];

  if (reference) {
    const ref = normalizeServiceReference(reference);
    rows = rows.filter((r) => normalizeServiceReference(r.reference) === ref);
    wanted.push(`service ${reference}`);
  }
  if (c.time) {
    const clock = salonClockMinutes({ time: c.time, meridiem: c.meridiem ?? null });
    if (!clock.ok) {
      issues.push({ code: clock.code, severity: "error", field: "time", message: timeIssueMessage(clock.code, "the appointment", c.time) });
      return preview([]);
    }
    rows = rows.filter((r) => r.scheduledAt && minutesOfDay(r.scheduledAt) === clock.minutes);
    const at = new Date(startOfBusinessDay(now).getTime() + clock.minutes * 60_000);
    wanted.push(`at ${formatClock(at)}`);
  }
  if (c.day) {
    const key = dayKey(c.day, now);
    rows = rows.filter((r) => r.scheduledAt && businessDateKey(r.scheduledAt) === key);
  }
  if (c.serviceType?.trim()) {
    const type = c.serviceType.trim();
    rows = rows.filter((r) => r.serviceType && (r.serviceType.toLowerCase() === type.toLowerCase() || matchServiceType([r.serviceType], type)));
    wanted.unshift(type.toLowerCase());
  }

  const appointments: PlanAppointment[] = rows.map((r, index) => ({
    index,
    serviceType: r.serviceType ?? "Service",
    at: r.scheduledAt?.toISOString() ?? null,
    spokenTime: c.time ?? null,
    reference: r.reference,
  }));
  if (appointments.length === 0) {
    issues.push({
      code: "CANCEL_NO_MATCH",
      severity: "error",
      field: "cancel",
      message: `No booked appointment matches${wanted.length ? ` ${wanted.join(" ")}` : ""}. Nothing will change.`,
    });
  } else if (appointments.length > 1) {
    issues.push({
      code: "CANCEL_AMBIGUOUS",
      severity: "error",
      field: "cancel",
      message: `${appointments.length} appointments match. Which one should we cancel? Say its service number.`,
    });
  }
  return preview(appointments);
}

/** The words of a service type that say what it is ("Hair care and styling" -> hair, care, styling). */
const meaningfulWords = (value: string) => typeWords(value).split(" ").filter((w) => w.length > 2 && w !== "and");

/** The salon's services whose distinctive words match what was said ("hair colour" and "Colour service"). */
function nearServiceTypes(known: string[], spoken: string): string[] {
  const words = meaningfulWords(spoken);
  return known.filter((k) => {
    const kw = meaningfulWords(k);
    return kw.length > 0 && words.length > 0 && (kw.every((w) => words.includes(w)) || words.every((w) => kw.includes(w)));
  });
}

/**
 * Service type for a booking: an exact match, or the one service a near-miss clearly points to
 * ("hair colour", or "air colour" from speech, is the salon's "Colour service"). The review shows the salon's own
 * name before anything is booked. With no match, or more than one, it is left for the review to ask.
 * Recipes stay stricter (they change estimates), see validateRecipe.
 */
/**
 * When no service name came through (speech-to-text can turn "hair colour" into "air colour" and the interpreter then
 * leaves it out), the sentence itself may still name exactly one service: every distinctive word of that service's name
 * appears in it. Otherwise the review asks, as before.
 */
export function serviceFromTranscript(known: string[], transcript: string | null | undefined): string | null {
  if (!transcript?.trim()) return null;
  const words = meaningfulWords(transcript);
  const hits = known.filter((k) => {
    const kw = meaningfulWords(k);
    return kw.length > 0 && kw.every((w) => words.includes(w));
  });
  return hits.length === 1 ? hits[0] : null;
}

export function bookingServiceType(known: string[], spoken: string | null | undefined): string | null {
  const exact = matchServiceType(known, spoken);
  if (exact || !spoken?.trim()) return exact;
  const near = nearServiceTypes(known, spoken);
  return near.length === 1 ? near[0] : null;
}

const productOption = (p: Pick<CatalogProduct, "code" | "name" | "shortName" | "baseUnit">): ProductOption => ({
  code: p.code,
  name: p.name,
  shortName: p.shortName,
  baseUnit: p.baseUnit,
});

/** Largest estimate per appointment, in the base unit. */
const MAX_ESTIMATE = 100_000;

/** A whole-number-friendly decimal string ("60.000" -> "60"). */
const plain = (value: string) => String(Number(value));

/** Current estimates per product code for one service type. */
export async function recipeEstimates(db: DbLike, sessionId: string, serviceType: string) {
  return db
    .select({
      productId: s.products.id,
      code: s.products.code,
      name: s.products.name,
      shortName: s.products.shortName,
      baseUnit: s.products.baseUnit,
      quantity: s.serviceMaterialRequirements.quantity,
    })
    .from(s.serviceMaterialRequirements)
    .innerJoin(s.products, eq(s.products.id, s.serviceMaterialRequirements.productId))
    .where(and(eq(s.serviceMaterialRequirements.sessionId, sessionId), eq(s.serviceMaterialRequirements.serviceType, serviceType)))
    .orderBy(s.products.sortOrder);
}

/**
 * Validates a spoken recipe: per-appointment amounts for one service type. Products resolve
 * exactly as stock entries do and amounts convert to the base unit; nothing is guessed.
 *
 * The service type matches the salon's own like bookings do. Words that match no service type
 * at all define a new one (that is how a salon adds a service), shown as new on review.
 * Words that contain, or are contained in, an existing type's words ("Hair colour" vs
 * "Colour service") must be clarified, so a near-miss never creates a duplicate service.
 */
export async function validateRecipe(db: DbLike, sessionId: string, input: RecipeDraftInput): Promise<Preview> {
  const issues = voiceWarnings(input);
  const known = await knownServiceTypes(db, sessionId);
  const spokenType = input.recipe.serviceType.trim();
  let serviceType = matchServiceType(known, spokenType);
  let newServiceType = false;
  if (!spokenType) {
    issues.push({ code: "SERVICE_TYPE_MISSING", severity: "error", field: "serviceType", message: "Which service is this for?" });
  } else if (!serviceType) {
    const words = meaningfulWords(spokenType);
    const near = known.filter((k) => {
      const kw = meaningfulWords(k);
      return kw.length > 0 && words.length > 0 && (kw.every((w) => words.includes(w)) || words.every((w) => kw.includes(w)));
    });
    if (near.length) {
      issues.push({
        code: "SERVICE_TYPE_UNCLEAR",
        severity: "error",
        field: "serviceType",
        message: `We heard "${spokenType}". Did you mean ${near.join(" or ")}? Please say the service's name as it is on your plan.`,
      });
    } else {
      newServiceType = true;
      issues.push({
        code: "SERVICE_TYPE_NEW",
        severity: "warning",
        field: "serviceType",
        message: `${capitalise(spokenType)} is a new service. Confirming adds it to your plan, so it can be booked.`,
      });
    }
    serviceType = capitalise(spokenType);
  }

  const catalog = await loadCatalog(db, sessionId);
  const current = serviceType && !newServiceType ? await recipeEstimates(db, sessionId, serviceType) : [];
  if (input.recipe.lines.length === 0) {
    issues.push({ code: "RECIPE_LINES_MISSING", severity: "error", field: "lines", message: "Which products, and how much for one appointment?" });
  }
  const lines: RecipeLinePreview[] = input.recipe.lines.map((line, index) => {
    const res = resolveProduct(catalog, line);
    if (res.issue) issues.push({ ...res.issue, lineIndex: index });
    const q = parseQuantity(line.quantity);
    if (q.issue) {
      const message = q.issue.code === "QUANTITY_MISSING" ? "How much does one appointment use?" : q.issue.message;
      issues.push({ ...q.issue, message, lineIndex: index });
    }
    let unit = line.unit ?? null;
    let base: string | null = null;
    let conversionText: string | null = null;
    if (res.product) {
      const conv = convertToBase(res.product, q.value, line.unit);
      for (const i of conv.issues) issues.push({ ...i, lineIndex: index });
      unit = conv.unit ?? unit;
      base = conv.base?.toString() ?? null;
      conversionText = conv.conversionText;
      // The same ceiling as the Plan screen's estimate editor.
      if (conv.base && conv.base.gt(MAX_ESTIMATE)) {
        issues.push({ code: "QUANTITY_TOO_LARGE", severity: "error", field: "quantity", lineIndex: index, message: "That amount looks too large for one appointment. Please check it." });
        base = null;
      }
    }
    const previous = res.product ? current.find((c) => c.code === res.product!.code) : undefined;
    return {
      index,
      spokenProduct: line.spokenProduct ?? null,
      product: res.product ? productOption(res.product) : null,
      candidates: res.candidates.map(productOption),
      enteredQuantity: q.value?.toString() ?? (line.quantity === null || line.quantity === undefined ? null : String(line.quantity)),
      enteredUnit: unit,
      quantity: base,
      conversionText,
      previous: previous ? plain(previous.quantity) : null,
    };
  });
  const seen = new Set<string>();
  for (const l of lines) {
    if (!l.product) continue;
    if (seen.has(l.product.code)) {
      issues.push({ code: "RECIPE_PRODUCT_REPEATED", severity: "error", field: "product", lineIndex: l.index, message: `${l.product.shortName} is listed twice. Say one amount for it.` });
    }
    seen.add(l.product.code);
  }
  const kept = current.filter((c) => !seen.has(c.code)).map((c) => ({ ...productOption(c), quantity: plain(c.quantity) }));

  return {
    kind: "SET_RECIPE",
    status: issues.some((i) => i.severity === "error") ? "NEEDS_CLARIFICATION" : "READY",
    source: input.source,
    transcript: input.transcript ?? null,
    appointments: [],
    recipe: { serviceType: serviceType ?? "", newServiceType, lines, kept },
    issues,
  };
}

async function storePlanDraft(db: Db, sessionId: string, input: PlanDraftInput, preview: Preview, now: Date): Promise<PlanDraft> {
  const expiresAt = new Date(now.getTime() + DRAFT_TTL_MINUTES * 60_000);
  // Tidy up this session's stale drafts, as stock drafts do.
  await db
    .delete(s.demoDrafts)
    .where(and(eq(s.demoDrafts.sessionId, sessionId), lt(s.demoDrafts.expiresAt, new Date(now.getTime() - 24 * 3_600_000))));
  const draft: PlanDraft = { ...preview, draftId: randomUUID(), expiresAt: expiresAt.toISOString() };
  await db
    .insert(s.demoDrafts)
    .values({ id: draft.draftId, sessionId, proposal: input, validated: draft, status: preview.status, expiresAt, createdAt: now });
  return draft;
}

/** Step 1 of 2 for spoken bookings: resolve each time in salon time and store a draft. The plan doesn't change. */
export async function prepareBookingDraft(db: Db, sessionId: string, rawInput: unknown, now = new Date()): Promise<PlanDraft> {
  const input = bookingDraftInputSchema.parse(rawInput);
  return storePlanDraft(db, sessionId, input, await validateBooking(db, sessionId, input, now), now);
}

/**
 * Fills in times the speaker didn't say, chosen on the review screen, and checks the booking again from scratch
 * (opening hours, clashes, times in the past). Returns a new draft; the plan still doesn't change until Confirm.
 * Only this session's unconfirmed booking drafts can be used, and times already heard are kept.
 */
export async function chooseBookingTimes(db: Db, sessionId: string, draftId: string, times: Record<string, string>, now = new Date()): Promise<PlanDraft> {
  const [row] = await db.select().from(s.demoDrafts).where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId)));
  const parsed = bookingDraftInputSchema.safeParse(row?.proposal);
  if (!row || row.status === "COMMITTED" || !parsed.success) throw new RequestError("DRAFT_NOT_FOUND", "This booking can't be changed any more. Please make it again.", 404);
  const input = parsed.data;
  const bookings = input.bookings.map((b, i) =>
    times[String(i)] && !b.time ? { ...b, time: times[String(i)], meridiem: null, day: b.day ?? "TOMORROW", spokenTime: b.spokenTime || times[String(i)] } : b,
  );
  const stillMissing = bookings.some((b) => !b.time);
  return prepareBookingDraft(
    db,
    sessionId,
    { ...input, bookings, voiceIssues: stillMissing ? input.voiceIssues : (input.voiceIssues ?? []).filter((i) => i.code !== VOICE_COUNT_MISMATCH) },
    now,
  );
}

/** Step 1 of 2 for a spoken cancellation: find exactly one booked appointment and store a draft. */
export async function prepareCancelDraft(db: Db, sessionId: string, rawInput: unknown, now = new Date()): Promise<PlanDraft> {
  const input = cancelDraftInputSchema.parse(rawInput);
  return storePlanDraft(db, sessionId, input, await validateCancel(db, sessionId, input, now), now);
}

/** Step 1 of 2 for a spoken recipe: resolve products and amounts per appointment and store a draft. Estimates don't change. */
export async function prepareRecipeDraft(db: Db, sessionId: string, rawInput: unknown, now = new Date()): Promise<PlanDraft> {
  const input = recipeDraftInputSchema.parse(rawInput);
  return storePlanDraft(db, sessionId, input, await validateRecipe(db, sessionId, input), now);
}
