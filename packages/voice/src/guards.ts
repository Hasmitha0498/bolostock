/**
 * Deterministic checks applied to every language-model proposal before it
 * leaves the voice package. The model may only propose; these rules make sure
 * it never sends a product outside the catalogue or a number nobody said.
 *
 * Deliberately NOT checked here (the host does it with live data): whether a
 * unit suits a product, whether a person or service exists, stock levels.
 */
import type {
  VoiceBookingV1_2,
  VoiceCancelV1_2,
  VoiceContextV1,
  VoiceInterpretation,
  VoiceInterpretationV1,
  VoiceInterpretationV1_2,
  VoiceLineV1,
  VoiceQuestionKind,
} from "../../contracts/voice";
import { wasSpoken } from "./numbers";

type Issue = VoiceInterpretationV1["issues"][number];
type V1Kind = VoiceQuestionKind;

const STOCK_INTENTS = new Set(["CONSUME", "RECEIVE", "WASTE"]);

/**
 * Words that say what happened to the stock. A stock entry needs one of them:
 * "one tin of bleach powder" alone could be a use, a delivery or a spill, so the
 * package asks instead of guessing (the host would otherwise get a confident wrong action).
 */
const ACTION_WORDS =
  /\b(us(e|ed|es|ing)|took|take|taken|applied|apply|mixed|mix|put|consumed|finished|for (service|client|customer|booking)|service \d|receiv(e|ed)|got|get|deliver(ed|y)?|came|arrived|bought|restock(ed)?|purchased|added|new (tin|tube|bottle|stock)|spill(ed|t)?|threw|thrown|throw|wasted?|expired|dropped|broke|broken|lost|leaked|damaged|spoiled|discarded)\b/i;

export function hasActionWord(transcript: string): boolean {
  return ACTION_WORDS.test(transcript);
}
/** Question kinds added in contract v1.1 (tomorrow's readiness). They require schemaVersion "1.1". */
export const V1_1_KINDS: ReadonlySet<string> = new Set(["TOMORROW_READINESS", "SERVICE_CAPACITY", "MATERIAL_SHORTAGE", "RECOMMENDED_ACTION"]);

/**
 * Service names as the host stores them. The host matches serviceType exactly,
 * and speech-to-text often writes "lightning" or "lighting" for "lightening".
 */
const SERVICE_TYPE_ALIASES: Record<string, string> = {
  lightening: "Lightening", lightning: "Lightening", lighting: "Lightening", lightener: "Lightening", lightenings: "Lightening", lightnings: "Lightening",
};

export function normaliseServiceType(value: string | null | undefined): string | null {
  const words = (value ?? "").trim().toLowerCase().replace(/\b(appointments?|services?|sessions?|bookings?)\b/g, "").trim();
  if (!words) return null;
  for (const word of words.split(/\s+/)) if (SERVICE_TYPE_ALIASES[word]) return SERVICE_TYPE_ALIASES[word];
  return words.replace(/\b\w/g, (c) => c.toUpperCase());
}

const UNIT_ALIASES: Record<string, string> = {
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gramme: "g", grammes: "g",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  ml: "ml", mls: "ml", millilitre: "ml", millilitres: "ml", milliliter: "ml", milliliters: "ml",
  l: "l", litre: "l", litres: "l", liter: "l", liters: "l",
  tube: "tube", tubes: "tube",
  bottle: "bottle", bottles: "bottle",
  tin: "tin", tins: "tin",
  tub: "tub", tubs: "tub",
  sheet: "sheet", sheets: "sheet",
  pack: "pack", packs: "pack", packet: "pack", packets: "pack",
};

/** Maps spoken unit words to the catalogue's unit labels; unknown words pass through lower-cased. */
export function normaliseUnit(unit: string | null | undefined): string | null {
  if (!unit) return null;
  const key = unit.trim().toLowerCase().replace(/\.$/, "");
  return UNIT_ALIASES[key] ?? key;
}

function addIssue(issues: Issue[], issue: Issue) {
  if (!issues.some((i) => i.code === issue.code && i.field === issue.field)) issues.push(issue);
}

/** Applies the rules and returns a contract-shaped interpretation with a recomputed status. */
export function applyGuards(input: VoiceInterpretation, context: VoiceContextV1): VoiceInterpretation {
  const catalogue = new Map(context.products.map((p) => [p.id, p]));
  const issues: Issue[] = [...input.issues];
  const transcript = input.transcript;
  let blocking = input.status === "NEEDS_CLARIFICATION";

  if (STOCK_INTENTS.has(input.intent) && !hasActionWord(input.transcript)) {
    return {
      ...base(input),
      status: "UNSUPPORTED",
      intent: "UNKNOWN",
      lines: [],
      issues: [{ code: "ACTION_MISSING", message: "Say what happened: used, received or thrown away." }],
    };
  }

  if (input.intent === "UNKNOWN" || input.status === "UNSUPPORTED") {
    return {
      ...base(input),
      status: "UNSUPPORTED",
      intent: "UNKNOWN",
      lines: [],
      issues: issues.length ? issues : [{ code: "UNSUPPORTED_REQUEST", message: "Not a stock entry or stock question." }],
    };
  }

  if (input.intent === "BOOK" || input.intent === "CANCEL_BOOKING") return guardPlanChange(input as VoiceInterpretationV1_2, context, issues, blocking);
  if (input.intent === "SET_RECIPE") return guardRecipe(input as VoiceInterpretationV1_2, context, catalogue, issues, blocking);

  if (input.intent === "UNDO") {
    // Undo is for stock entries. "Cancel the 2 PM appointment" is a booking change, never an undo.
    if (/\b(appointments?|bookings?)\b/i.test(transcript)) {
      return { ...base(input), status: "UNSUPPORTED", intent: "UNKNOWN", lines: [], issues: [{ code: "UNSUPPORTED_REQUEST", message: "Not a stock entry or stock question." }] };
    }
    // The host picks the entry to undo; nothing else from the model is kept.
    return { ...base(input), schemaVersion: "1.2", status: "READY", intent: "UNDO", lines: [], issues: [] };
  }

  // The at-risk bookings question is valid in contract v1.2 but not offered by the prompt yet.
  const notYet = { ...base(input), status: "UNSUPPORTED" as const, intent: "UNKNOWN" as const, lines: [], issues: [{ code: "UNSUPPORTED_REQUEST", message: "Not supported by voice yet." }] };

  if (input.intent === "ASK") {
    if (!input.question) {
      return { ...base(input), status: "UNSUPPORTED", intent: "UNKNOWN", lines: [], issues: [{ code: "UNSUPPORTED_REQUEST", message: "Not a supported stock question." }] };
    }
    const q = input.question;
    if (q.kind === "AT_RISK_BOOKINGS") return notYet;
    const productId = q.productId && catalogue.has(q.productId) ? q.productId : null;
    if (!V1_1_KINDS.has(q.kind)) {
      return { ...base(input), status: "READY", intent: "ASK", lines: [], question: { kind: q.kind as V1Kind, productId, period: q.period ?? null }, issues: [] };
    }
    // v1.1 readiness questions. serviceType and count only matter for SERVICE_CAPACITY.
    const capacity = q.kind === "SERVICE_CAPACITY";
    const rawCount = capacity && "count" in q ? q.count : null;
    const count =
      typeof rawCount === "number" && Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 20 && (wasSpoken(rawCount, transcript) || (rawCount === 1 && /\b(another|one more|an extra)\b/i.test(transcript)))
        ? rawCount
        : null;
    const serviceType = capacity && "serviceType" in q ? normaliseServiceType(q.serviceType) : null;
    return {
      ...base(input),
      schemaVersion: "1.1",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: q.kind, productId, period: q.period ?? null, serviceType, count },
      issues: [],
    };
  }

  const guarded = guardLines(input.lines, "lines", STOCK_INTENTS.has(input.intent), catalogue, transcript, issues);
  const lines = guarded.lines;
  if (guarded.blocking) blocking = true;

  if (STOCK_INTENTS.has(input.intent) && lines.length === 0) {
    blocking = true;
    addIssue(issues, { code: "PRODUCT_MISSING", field: "lines", message: "No product was mentioned." });
  }

  const out: VoiceInterpretationV1 = { ...base(input), status: "READY", intent: input.intent, lines, issues };
  if (input.actorName) out.actorName = input.actorName.trim();
  if (input.serviceReference) out.serviceReference = String(input.serviceReference).trim();
  if (input.intent === "WASTE" && input.wasteReason) out.wasteReason = capitalise(input.wasteReason.trim());

  if (input.intent === "CORRECT") {
    const c = input.correction ?? {};
    const keep = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 && wasSpoken(n, transcript) ? n : null);
    const correction = {
      targetReference: c.targetReference ?? input.serviceReference ?? null,
      spokenProduct: c.spokenProduct ?? null,
      oldQuantity: keep(c.oldQuantity),
      newQuantity: keep(c.newQuantity),
      unit: normaliseUnit(c.unit),
    };
    out.correction = correction;
    if (!correction.targetReference) {
      blocking = true;
      addIssue(issues, { code: "CORRECTION_TARGET_MISSING", field: "correction.targetReference", message: "No service or entry was mentioned." });
    }
    if (correction.newQuantity === null) {
      blocking = true;
      addIssue(issues, { code: "QUANTITY_MISSING", field: "correction.newQuantity", message: "The new amount was not clear." });
    }
    if (!correction.spokenProduct) {
      blocking = true;
      addIssue(issues, { code: "PRODUCT_MISSING", field: "correction.spokenProduct", message: "No product was mentioned." });
    }
  }

  if (blocking && issues.length === 0) addIssue(issues, { code: "NEEDS_CLARIFICATION", message: "Please say that again with the product and amount." });
  out.status = blocking ? "NEEDS_CLARIFICATION" : "READY";
  return out;
}

/**
 * Per-line rules shared by stock entries and recipes: the product must be in the catalogue (or
 * ambiguous between catalogue products), and every quantity must have been spoken. Units are
 * normalised, never converted. `prefix` names the field in issues ("lines" or "recipe.lines").
 */
function guardLines(
  rawLines: VoiceLineV1[],
  prefix: string,
  quantityRequired: boolean,
  catalogue: Map<string, VoiceContextV1["products"][number]>,
  transcript: string,
  issues: Issue[],
): { lines: VoiceLineV1[]; blocking: boolean } {
  let blocking = false;
  const lines = rawLines.map((raw, index) => {
    const line: VoiceLineV1 = {
      spokenProduct: (raw.spokenProduct ?? "").trim(),
      productId: raw.productId,
      quantity: raw.quantity,
      unit: normaliseUnit(raw.unit),
    };
    const alternatives = (raw.alternatives ?? []).filter((id, i, all) => catalogue.has(id) && all.indexOf(id) === i);

    if (line.productId && !catalogue.has(line.productId)) line.productId = null;
    if (line.productId) {
      // A safe match never needs alternatives.
    } else if (alternatives.length > 0) {
      line.alternatives = alternatives;
      blocking = true;
      addIssue(issues, {
        code: "PRODUCT_AMBIGUOUS",
        field: `${prefix}.${index}.productId`,
        message: `Could be ${alternatives.map((id) => catalogue.get(id)!.name).join(" or ")}.`,
      });
    } else if (!line.spokenProduct) {
      blocking = true;
      addIssue(issues, { code: "PRODUCT_MISSING", field: `${prefix}.${index}.productId`, message: "No product was mentioned." });
    } else {
      blocking = true;
      addIssue(issues, { code: "PRODUCT_UNKNOWN", field: `${prefix}.${index}.productId`, message: `"${line.spokenProduct}" is not in the product list.` });
    }

    if (line.quantity !== null && (!Number.isFinite(line.quantity) || line.quantity <= 0 || !wasSpoken(line.quantity, transcript))) {
      line.quantity = null;
      line.unit = null;
      blocking = true;
      addIssue(issues, { code: "QUANTITY_UNCLEAR", field: `${prefix}.${index}.quantity`, message: "The amount was not clear." });
    }
    if (line.quantity === null && quantityRequired) {
      blocking = true;
      if (!issues.some((i) => i.field === `${prefix}.${index}.quantity`)) {
        addIssue(issues, { code: "QUANTITY_MISSING", field: `${prefix}.${index}.quantity`, message: "No amount was mentioned." });
      }
    }
    return line;
  });
  return { lines, blocking };
}

/* ------------------------------------------------------------- bookings (v1.2) */

const COUNT_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const COUNT_PHRASE = /(?<!\bat\s)\b(\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)(?!\s*[ap]\.?\s?m\b)(\s+(?:[a-z-]+\s+){0,3}?(?:bookings?|appointments?)\b)/i;

/** How many bookings were asked for ("three colour bookings" = 3), or null when no count was said. A time ("at 2") is never a count. */
export function spokenBookingCount(transcript: string): number | null {
  const m = COUNT_PHRASE.exec(transcript);
  if (!m) return null;
  const word = m[1].toLowerCase();
  return /^\d+$/.test(word) ? Number(word) : COUNT_WORDS[word];
}

/**
 * The words a time can come from: without the booking count ("three bookings") and without
 * "a"/"an", so neither can pass as a spoken hour ("three ... at 11 and 2" never confirms 3:00).
 */
export function timeWords(transcript: string): string {
  return transcript.replace(COUNT_PHRASE, (_all, _count: string, rest: string) => ` ${rest}`).replace(/\b(a|an)\b/gi, " ");
}

/** am or pm, only when it was actually said. */
function spokenMeridiem(value: string | null | undefined, transcript: string): "AM" | "PM" | null {
  if (value === "PM" && /(^|[^a-z])p\.?\s?m\b/i.test(transcript)) return "PM";
  if (value === "AM" && /(^|[^a-z])a\.?\s?m\b/i.test(transcript)) return "AM";
  return null;
}

/** Keeps an "HH:MM" time only when its hour (and any minutes) were said. Never accepts a converted 24-hour time nobody said. */
export function spokenClock(value: string | null | undefined, transcript: string): string | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value ?? "");
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  // "14:00" for a spoken "2": keep the hour as heard.
  if (hour > 12 && !wasSpoken(hour, transcript) && wasSpoken(hour - 12, transcript)) hour -= 12;
  const hourSaid = wasSpoken(hour, transcript) || (minute > 0 && wasSpoken(hour * 100 + minute, transcript));
  const minuteSaid =
    minute === 0 ||
    wasSpoken(minute, transcript) ||
    wasSpoken(hour * 100 + minute, transcript) ||
    (minute === 30 && /\bhalf\b/i.test(transcript)) ||
    ((minute === 15 || minute === 45) && /\bquarter\b/i.test(transcript));
  return hourSaid && minuteSaid ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` : null;
}

const serviceWords = (value: string) =>
  new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w && !/^(services?|appointments?|bookings?|sessions?|and)$/.test(w)),
  );

/** Snaps spoken service words to one of the salon's service types when exactly one fits; otherwise keeps the words (the host checks). */
export function snapServiceType(value: string | null | undefined, serviceTypes: string[]): string {
  const spoken = (value ?? "").trim();
  if (!spoken) return "";
  const exact = serviceTypes.find((t) => t.toLowerCase() === spoken.toLowerCase());
  if (exact) return exact;
  const alias = normaliseServiceType(spoken);
  const aliased = serviceTypes.find((t) => t === alias);
  if (aliased) return aliased;
  const words = serviceWords(spoken);
  const fits = serviceTypes.filter((t) => {
    const tw = serviceWords(t);
    if (!tw.size || !words.size) return false;
    return [...tw].every((w) => words.has(w)) || [...words].every((w) => tw.has(w));
  });
  return fits.length === 1 ? fits[0] : spoken;
}

const DAY = /^(TODAY|TOMORROW|\d{4}-\d{2}-\d{2})$/;
const validDay = (day: string | null | undefined) => (day && DAY.test(day) ? day : null);

function guardPlanChange(input: VoiceInterpretationV1_2, context: VoiceContextV1, issues: Issue[], blocking: boolean): VoiceInterpretationV1_2 {
  const transcript = input.transcript;
  // Only a booking request carries a count; "the 2 PM appointment" is a time.
  const spokenTimes = input.intent === "BOOK" ? timeWords(transcript) : transcript.replace(/\b(a|an)\b/gi, " ");
  const types = context.serviceTypes ?? [];
  const out: VoiceInterpretationV1_2 = { ...base(input), schemaVersion: "1.2", status: "READY", intent: input.intent, lines: [], issues };

  if (input.intent === "BOOK") {
    const bookings: VoiceBookingV1_2[] = (input.bookings ?? []).map((b, index) => {
      const time = spokenClock(b.time, spokenTimes);
      if (b.time && !time) {
        blocking = true;
        addIssue(issues, { code: "TIME_UNCLEAR", field: `bookings.${index}.time`, message: "The time was not clear." });
      }
      return {
        serviceType: snapServiceType(b.serviceType, types),
        day: validDay(b.day),
        time,
        spokenTime: (b.spokenTime ?? "").trim(),
        meridiem: time ? spokenMeridiem(b.meridiem, transcript) : null,
      };
    });
    const count = spokenBookingCount(transcript);
    if (count !== null && count !== bookings.length && count <= 20) {
      blocking = true;
      const said = bookings.filter((b) => b.time).length;
      addIssue(issues, {
        code: "BOOKING_COUNT_MISMATCH",
        field: "bookings",
        message: `You asked for ${count} ${count === 1 ? "booking" : "bookings"} but said ${said} ${said === 1 ? "time" : "times"}. Please say a time for each booking.`,
      });
      // One entry per booking asked for, so the review can ask for each missing time.
      while (bookings.length < count) {
        bookings.push({ serviceType: bookings[0]?.serviceType ?? "", day: bookings[0]?.day ?? null, time: null, spokenTime: "", meridiem: null });
      }
    }
    if (bookings.length === 0) {
      blocking = true;
      addIssue(issues, { code: "BOOKINGS_MISSING", field: "bookings", message: "No booking was mentioned." });
    }
    out.bookings = bookings;
  } else {
    const c = input.cancel ?? {};
    const time = spokenClock(c.time, spokenTimes);
    const cancel: VoiceCancelV1_2 = {
      reference: c.reference?.trim() || input.serviceReference?.trim() || null,
      time,
      meridiem: time ? spokenMeridiem(c.meridiem, transcript) : null,
      serviceType: c.serviceType?.trim() ? snapServiceType(c.serviceType, types) : null,
      day: validDay(c.day),
    };
    if (!cancel.reference && !cancel.time && !cancel.serviceType) {
      blocking = true;
      addIssue(issues, { code: "CANCEL_TARGET_MISSING", field: "cancel", message: "No appointment time or service number was mentioned." });
    }
    out.cancel = cancel;
  }

  if (blocking && issues.length === 0) addIssue(issues, { code: "NEEDS_CLARIFICATION", message: "Please say that again with the service and time." });
  out.status = blocking ? "NEEDS_CLARIFICATION" : "READY";
  return out;
}

/* -------------------------------------------------------------- recipes (v1.2) */

/** A spoken recipe: one service type and an amount per appointment for each product. Every amount must have been said. */
function guardRecipe(
  input: VoiceInterpretationV1_2,
  context: VoiceContextV1,
  catalogue: Map<string, VoiceContextV1["products"][number]>,
  issues: Issue[],
  blocking: boolean,
): VoiceInterpretationV1_2 {
  const raw = input.recipe ?? { serviceType: "", lines: [] };
  const serviceType = snapServiceType(raw.serviceType, context.serviceTypes ?? []);
  if (!serviceType) {
    blocking = true;
    addIssue(issues, { code: "SERVICE_TYPE_MISSING", field: "recipe.serviceType", message: "No service was mentioned." });
  }
  const guarded = guardLines(raw.lines ?? [], "recipe.lines", true, catalogue, input.transcript, issues);
  if (guarded.blocking) blocking = true;
  if (guarded.lines.length === 0) {
    blocking = true;
    addIssue(issues, { code: "PRODUCT_MISSING", field: "recipe.lines", message: "No product was mentioned." });
  }
  if (blocking && issues.length === 0) addIssue(issues, { code: "NEEDS_CLARIFICATION", message: "Please say that again with the service, products and amounts." });
  return {
    ...base(input),
    schemaVersion: "1.2",
    status: blocking ? "NEEDS_CLARIFICATION" : "READY",
    intent: "SET_RECIPE",
    lines: [],
    recipe: { serviceType, lines: guarded.lines },
    issues,
  };
}

function base(input: VoiceInterpretation) {
  return { schemaVersion: "1.0" as const, requestId: input.requestId, transcript: input.transcript, locale: input.locale };
}

function capitalise(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
