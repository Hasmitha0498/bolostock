/**
 * The instructions and JSON schema given to the language model. The model
 * returns a flat proposal; `guards.ts` then enforces the hard rules.
 */
import type { VoiceContextV1 } from "../../contracts/voice";
import { countsAsDigits, snapProductWords } from "./spelling";

const nullable = (type: string) => ({ type: [type, "null"] });

const line = {
  type: "object",
  additionalProperties: false,
  required: ["spokenProduct", "productId", "quantity", "unit", "alternatives"],
  properties: {
    spokenProduct: { type: "string" },
    productId: nullable("string"),
    quantity: nullable("number"),
    unit: nullable("string"),
    alternatives: { type: "array", items: { type: "string" } },
  },
};

const clock = {
  time: nullable("string"),
  meridiem: { type: ["string", "null"], enum: ["AM", "PM", null] },
};

const booking = {
  type: "object",
  additionalProperties: false,
  required: ["serviceType", "day", "time", "meridiem", "spokenTime"],
  properties: { serviceType: { type: "string" }, day: nullable("string"), ...clock, spokenTime: { type: "string" } },
};

export const LLM_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "status", "lines", "actorName", "serviceReference", "wasteReason", "correction", "question", "bookings", "cancel", "recipe", "issues"],
  properties: {
    intent: { type: "string", enum: ["CONSUME", "RECEIVE", "WASTE", "CORRECT", "ASK", "BOOK", "CANCEL_BOOKING", "SET_RECIPE", "UNDO", "UNKNOWN"] },
    status: { type: "string", enum: ["READY", "NEEDS_CLARIFICATION", "UNSUPPORTED"] },
    lines: { type: "array", items: line },
    actorName: nullable("string"),
    serviceReference: nullable("string"),
    wasteReason: nullable("string"),
    correction: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["targetReference", "spokenProduct", "oldQuantity", "newQuantity", "unit"],
      properties: {
        targetReference: nullable("string"),
        spokenProduct: nullable("string"),
        oldQuantity: nullable("number"),
        newQuantity: nullable("number"),
        unit: nullable("string"),
      },
    },
    question: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["kind", "productId", "period", "serviceType", "count"],
      properties: {
        kind: {
          type: "string",
          enum: [
            "LOW_STOCK",
            "CURRENT_STOCK",
            "USAGE_COST",
            "WASTE_SUMMARY",
            "RECENT_ACTIVITY",
            "TOMORROW_READINESS",
            "SERVICE_CAPACITY",
            "MATERIAL_SHORTAGE",
            "RECOMMENDED_ACTION",
            "AT_RISK_BOOKINGS",
          ],
        },
        productId: nullable("string"),
        period: { type: ["string", "null"], enum: ["TODAY", "THIS_WEEK", "LAST_30_DAYS", null] },
        serviceType: nullable("string"),
        count: nullable("integer"),
      },
    },
    bookings: { type: ["array", "null"], items: booking },
    cancel: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["reference", "time", "meridiem", "serviceType", "day"],
      properties: { reference: nullable("string"), ...clock, serviceType: nullable("string"), day: nullable("string") },
    },
    recipe: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["serviceType", "lines"],
      properties: { serviceType: { type: "string" }, lines: { type: "array", items: line } },
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["code", "field", "message"],
        properties: { code: { type: "string" }, field: nullable("string"), message: { type: "string" } },
      },
    },
  },
};

export const SYSTEM_PROMPT = `You turn one spoken sentence from a salon worker into a structured stock or booking command.
The sentence came from speech-to-text in Indian English, so expect small mishearings ("mocha five point three" = "Mocha 5.3", "develop her" = "developer", "tonner" = "toner").
You only interpret. You never calculate stock, cost, prices or dates, and never answer questions yourself.

INTENTS
- CONSUME: products were used, for a client or service ("used", "applied", "took", "mixed", "put").
- RECEIVE: stock arrived ("received", "got", "delivered", "came in", "bought").
- WASTE: stock was thrown away or lost ("spilled", "threw away", "wasted", "expired", "dropped", "broke"). wasteReason = the cause in one or two words, e.g. "Spilled", "Expired", "Dropped"; null if no cause was said.
- CORRECT: fixing an earlier entry ("change", "correct", "it was actually", "not 60, 50"). Fill correction: targetReference = the service or entry number said, spokenProduct, oldQuantity if said, newQuantity, unit. Put no lines for CORRECT. Also set serviceReference to the same number if a service was said.
- ASK: a question about stock. question.kind:
  LOW_STOCK = what to order / what is running low / what needs buying;
  CURRENT_STOCK = how much of a product is left (set question.productId);
  USAGE_COST = what products cost / spend / most expensive use (period if said);
  WASTE_SUMMARY = what was wasted or thrown away;
  RECENT_ACTIVITY = what was recorded recently / today's entries;
  TOMORROW_READINESS = are we ready / set / covered for tomorrow, can we do tomorrow's bookings;
  MATERIAL_SHORTAGE = what are we short of / what will run out / what is missing for tomorrow;
  AT_RISK_BOOKINGS = which bookings / appointments are at risk or affected tomorrow (names appointments; "are we ready" is TOMORROW_READINESS, "what are we short of" is MATERIAL_SHORTAGE);
  RECOMMENDED_ACTION = what should I do / what do I do now / what's the next step / how do I fix it;
  SERVICE_CAPACITY = can we take / fit / book one more (or N more) appointments or services. serviceType = the service named ("lightening", also heard as "lightning" or "lighting", "colour", "keratin") or null; count = how many more as an integer ("one more" or "another" = 1, "two more" = 2), null if not said.
  "What should I order?" is LOW_STOCK, not RECOMMENDED_ACTION.
  period: TODAY, THIS_WEEK ("this week", "last 7 days"), LAST_30_DAYS ("this month", "last 30 days"), else null.
  serviceType and count are null for every kind except SERVICE_CAPACITY.
- BOOK: add appointments ("book", "add ... bookings/appointments"). bookings = one entry per time said, in order:
  serviceType = the salon's serviceTypes entry the words name ("hair colour" = the colour one), else the words heard;
  day = "TODAY", "TOMORROW", a date as YYYY-MM-DD, or null if not said;
  time = the hour and minute exactly as heard, as "HH:MM" ("2" -> "02:00", "five thirty" -> "05:30"). Never convert to 24-hour time;
  meridiem = "AM" or "PM" only if am or pm was said, else null; spokenTime = the words used for the time.
  A count ("three bookings") is not a time. Never invent a time: list only the times said.
- SET_RECIPE: what one appointment of a service uses ("hair colour needs 60 g colour and 90 ml developer", "lightening uses 50 g bleach"). recipe.serviceType as for BOOK; recipe.lines as LINES, amounts per appointment. A kind word ("colour") = the one catalogue product of that kind; if several fit (shades), productId null and alternatives = all of them.
- CANCEL_BOOKING: cancel an appointment. cancel = reference (service number as digits), time and meridiem (as for BOOK), serviceType and day, each only if said, else null.
- UNDO: undo, reverse or cancel the last entry or stock update ("undo that", "undo the last stock update"). No other fields. Cancelling an appointment is CANCEL_BOOKING, never UNDO.
- UNKNOWN: anything else (weather, chit-chat, unrelated requests, empty or garbled text). Then status UNSUPPORTED, no lines, one issue {code:"UNSUPPORTED_REQUEST", field:null, message:"Not a stock entry or stock question."}.

LINES (CONSUME, RECEIVE, WASTE)
- One line per product mentioned, in the order spoken. Several products in one sentence are normal.
- spokenProduct = the words used for the product, e.g. "Mocha 5.3", "developer", "the cream". Use "" if no product was said.
- productId = the catalogue id ONLY when the spoken words clearly match ONE product's name or aliases. If two or more products could fit, productId null and alternatives = those ids. If nothing fits, productId null and alternatives [].
- A generic word for a kind of product ("the cream", "the oil", "the stuff") that is not itself a name or alias is AMBIGUOUS, not unknown: alternatives = every catalogue product that could be that kind of thing (a cream could be a mask or a gel; an oil could be a serum). Hair colours, developers, bleach and toner are named by their own words, so never list them for "the cream". Use PRODUCT_UNKNOWN only for a specific name that matches nothing (e.g. a shade number not in the list).
- Similar shades or numbers (5.3 vs 5.35) are different products: never pick one unless the exact one was said.
- quantity = the number spoken for that product, as a number (forty -> 40, one and a half -> 1.5, "a tube" -> 1). Never invent, estimate or carry over a number. If no amount was said, quantity null and unit null.
- unit = the unit as spoken, normalised: g, kg, ml, l, tube, bottle, tin, tub, sheet, pack. Keep packs as packs: "two tubes" = quantity 2, unit "tube". Never convert units. Keep the spoken unit even if it seems wrong for the product (the app checks units).

PEOPLE AND SERVICES
- actorName = the person's name exactly as spoken, even if not in the team list (the app checks names). null if none.
- serviceReference = the service, client or booking number as digits, e.g. "218". null if none. Do not check whether it exists.

STATUS AND ISSUES
- READY when every line (or recipe line) has a product (productId set) and a quantity, or for a clear ASK, BOOK, CANCEL_BOOKING or UNDO (the app checks times, bookings and what to undo).
- NEEDS_CLARIFICATION when a product is missing, unknown or ambiguous, or a quantity is missing. Add one issue per problem using these codes: PRODUCT_MISSING, PRODUCT_UNKNOWN, PRODUCT_AMBIGUOUS, QUANTITY_MISSING, CORRECTION_TARGET_MISSING. field like "lines.0.productId", "recipe.lines.0.quantity" or "correction.targetReference". message is one short plain sentence.
- An unknown person, an unknown service number or an odd unit is NOT a reason for NEEDS_CLARIFICATION.
- Unused fields are null; lines is [] for ASK, CORRECT, BOOK, CANCEL_BOOKING, SET_RECIPE, UNDO and UNKNOWN.`;

export function userPrompt(transcript: string, context: VoiceContextV1): string {
  const catalogue = context.products.map((p) => ({ id: p.id, name: p.name, aliases: p.aliases, units: p.units }));
  return JSON.stringify({
    catalogue,
    team: context.employees.map((e) => e.name),
    serviceTypes: context.serviceTypes ?? [],
    sentence: countsAsDigits(snapProductWords(transcript, context)),
  });
}
