/**
 * Deterministic checks applied to every language-model proposal before it
 * leaves the voice package. The model may only propose; these rules make sure
 * it never sends a product outside the catalogue or a number nobody said.
 *
 * Deliberately NOT checked here (the host does it with live data): whether a
 * unit suits a product, whether a person or service exists, stock levels.
 */
import type { VoiceContextV1, VoiceInterpretation, VoiceInterpretationV1, VoiceLineV1, VoiceQuestionKind } from "../../contracts/voice";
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

  // Contract v1.2 plan changes, undo and at-risk bookings are not offered by the prompt yet.
  const notYet = { ...base(input), status: "UNSUPPORTED" as const, intent: "UNKNOWN" as const, lines: [], issues: [{ code: "UNSUPPORTED_REQUEST", message: "Not supported by voice yet." }] };
  if (input.intent === "BOOK" || input.intent === "CANCEL_BOOKING" || input.intent === "SET_RECIPE" || input.intent === "UNDO") return notYet;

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

  const lines: VoiceLineV1[] = input.lines.map((raw, index) => {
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
        field: `lines.${index}.productId`,
        message: `Could be ${alternatives.map((id) => catalogue.get(id)!.name).join(" or ")}.`,
      });
    } else if (!line.spokenProduct) {
      blocking = true;
      addIssue(issues, { code: "PRODUCT_MISSING", field: `lines.${index}.productId`, message: "No product was mentioned." });
    } else {
      blocking = true;
      addIssue(issues, { code: "PRODUCT_UNKNOWN", field: `lines.${index}.productId`, message: `"${line.spokenProduct}" is not in the product list.` });
    }

    if (line.quantity !== null && (!Number.isFinite(line.quantity) || line.quantity <= 0 || !wasSpoken(line.quantity, transcript))) {
      line.quantity = null;
      line.unit = null;
      blocking = true;
      addIssue(issues, { code: "QUANTITY_UNCLEAR", field: `lines.${index}.quantity`, message: "The amount was not clear." });
    }
    if (line.quantity === null && STOCK_INTENTS.has(input.intent)) {
      blocking = true;
      if (!issues.some((i) => i.field === `lines.${index}.quantity`)) {
        addIssue(issues, { code: "QUANTITY_MISSING", field: `lines.${index}.quantity`, message: "No amount was mentioned." });
      }
    }
    return line;
  });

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

function base(input: VoiceInterpretation) {
  return { schemaVersion: "1.0" as const, requestId: input.requestId, transcript: input.transcript, locale: input.locale };
}

function capitalise(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
