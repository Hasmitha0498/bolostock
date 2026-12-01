/**
 * Runtime validation for the voice contract: frozen v1.0 plus the backward-compatible v1.1 and v1.2 extensions.
 * Mirrors `./voice.ts` exactly. `.strict()` rejects unknown properties so that
 * no unexpected field can silently control a stock action (contract rule 1).
 */
import { z } from "zod";
import type { VoiceContextV1, VoiceInterpretation, VoiceInterpretationV1, VoiceInterpretationV1_1, VoiceInterpretationV1_2 } from "./voice";

const nullableString = z.string().max(500).nullable();
const finiteNumber = z.number().finite();

export const voiceLineV1Schema = z
  .object({
    spokenProduct: z.string().max(200),
    productId: z.string().max(100).nullable(),
    quantity: finiteNumber.nullable(),
    unit: z.string().max(40).nullable(),
    alternatives: z.array(z.string().max(100)).max(10).optional(),
  })
  .strict();

export const voiceInterpretationV1Schema = z
  .object({
    schemaVersion: z.literal("1.0"),
    requestId: z.string().min(1).max(200),
    transcript: z.string().max(2000),
    locale: z.string().min(2).max(20),
    status: z.enum(["READY", "NEEDS_CLARIFICATION", "UNSUPPORTED"]),
    intent: z.enum(["CONSUME", "RECEIVE", "WASTE", "CORRECT", "ASK", "UNKNOWN"]),
    lines: z.array(voiceLineV1Schema).max(20),
    actorName: nullableString.optional(),
    serviceReference: z.string().max(50).nullable().optional(),
    wasteReason: nullableString.optional(),
    correction: z
      .object({
        targetReference: z.string().max(100).nullable().optional(),
        spokenProduct: z.string().max(200).nullable().optional(),
        oldQuantity: finiteNumber.nullable().optional(),
        newQuantity: finiteNumber.nullable().optional(),
        unit: z.string().max(40).nullable().optional(),
      })
      .strict()
      .optional(),
    question: z
      .object({
        kind: z.enum(["LOW_STOCK", "CURRENT_STOCK", "USAGE_COST", "WASTE_SUMMARY", "RECENT_ACTIVITY"]),
        productId: z.string().max(100).nullable().optional(),
        period: z.enum(["TODAY", "THIS_WEEK", "LAST_30_DAYS"]).nullable().optional(),
      })
      .strict()
      .optional(),
    issues: z
      .array(
        z
          .object({
            code: z.string().max(80),
            field: z.string().max(80).optional(),
            message: z.string().max(500),
          })
          .strict(),
      )
      .max(30),
  })
  .strict();

/** v1.1: the same as v1.0, plus readiness question kinds and optional serviceType/count. */
export const voiceInterpretationV1_1Schema = voiceInterpretationV1Schema
  .extend({
    schemaVersion: z.literal("1.1"),
    question: z
      .object({
        kind: z.enum([
          "LOW_STOCK",
          "CURRENT_STOCK",
          "USAGE_COST",
          "WASTE_SUMMARY",
          "RECENT_ACTIVITY",
          "TOMORROW_READINESS",
          "SERVICE_CAPACITY",
          "MATERIAL_SHORTAGE",
          "RECOMMENDED_ACTION",
        ]),
        productId: z.string().max(100).nullable().optional(),
        period: z.enum(["TODAY", "THIS_WEEK", "LAST_30_DAYS"]).nullable().optional(),
        serviceType: z.string().max(80).nullable().optional(),
        count: z.number().int().min(1).max(20).nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const bookingDay = z.union([z.enum(["TODAY", "TOMORROW"]), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
/** Hour and minute as heard, e.g. "02:00" for "two". */
const spokenClock = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/);

/** v1.2: the same as v1.1, plus booking, cancel, recipe and undo intents and the at-risk bookings question. */
export const voiceInterpretationV1_2Schema = voiceInterpretationV1_1Schema
  .extend({
    schemaVersion: z.literal("1.2"),
    intent: z.enum(["CONSUME", "RECEIVE", "WASTE", "CORRECT", "ASK", "UNKNOWN", "BOOK", "CANCEL_BOOKING", "SET_RECIPE", "UNDO"]),
    question: z
      .object({
        kind: z.enum([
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
        ]),
        productId: z.string().max(100).nullable().optional(),
        period: z.enum(["TODAY", "THIS_WEEK", "LAST_30_DAYS"]).nullable().optional(),
        serviceType: z.string().max(80).nullable().optional(),
        count: z.number().int().min(1).max(20).nullable().optional(),
      })
      .strict()
      .optional(),
    bookings: z
      .array(
        z
          .object({
            serviceType: z.string().max(80),
            day: bookingDay.nullable(),
            time: spokenClock.nullable(),
            spokenTime: z.string().max(80),
            meridiem: z.enum(["AM", "PM"]).nullable().optional(),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    cancel: z
      .object({
        reference: z.string().max(50).nullable().optional(),
        time: spokenClock.nullable().optional(),
        meridiem: z.enum(["AM", "PM"]).nullable().optional(),
        serviceType: z.string().max(80).nullable().optional(),
        day: bookingDay.nullable().optional(),
      })
      .strict()
      .optional(),
    recipe: z
      .object({
        serviceType: z.string().max(80),
        lines: z.array(voiceLineV1Schema).max(20),
      })
      .strict()
      .optional(),
  })
  .strict();

export const voiceInterpretationSchema = z.union([voiceInterpretationV1Schema, voiceInterpretationV1_1Schema, voiceInterpretationV1_2Schema]);

export const voiceContextV1Schema = z
  .object({
    schemaVersion: z.literal("1.0"),
    locale: z.string(),
    allowedIntents: z.array(z.enum(["CONSUME", "RECEIVE", "WASTE", "CORRECT", "ASK"])),
    products: z.array(
      z.object({ id: z.string(), name: z.string(), aliases: z.array(z.string()), units: z.array(z.string()) }).strict(),
    ),
    employees: z.array(z.object({ id: z.string(), name: z.string() }).strict()),
    recentServiceReferences: z.array(z.string()),
    serviceTypes: z.array(z.string()).optional(),
  })
  .strict();

// Compile-time guarantee that the schemas and the frozen types stay identical.
type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const interpretationMatches: Equals<z.infer<typeof voiceInterpretationV1Schema>, VoiceInterpretationV1> = true;
const contextMatches: Equals<z.infer<typeof voiceContextV1Schema>, VoiceContextV1> = true;
// v1.1 is declared as v1.0 with changes, so check it both ways (same shape) rather than identical spelling.
type SameShape<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const interpretationV1_1Matches: SameShape<z.infer<typeof voiceInterpretationV1_1Schema>, VoiceInterpretationV1_1> = true;
const interpretationV1_2Matches: SameShape<z.infer<typeof voiceInterpretationV1_2Schema>, VoiceInterpretationV1_2> = true;
void interpretationV1_1Matches;
void interpretationV1_2Matches;
void interpretationMatches;
void contextMatches;

type Parsed<T> = { ok: true; value: T } | { ok: false; issues: Array<{ path: string; message: string }> };

/** Frozen v1.0 parser, unchanged: accepts only v1.0 messages. The voice package uses this. */
export type ParsedInterpretation = Parsed<VoiceInterpretationV1>;

export function parseVoiceInterpretation(input: unknown): ParsedInterpretation {
  return toParsed(voiceInterpretationV1Schema.safeParse(input));
}

/** Host parser: accepts v1.0, v1.1 (readiness questions) or v1.2 (plan changes and undo). Used by the host adapter. */
export type ParsedAnyInterpretation = Parsed<VoiceInterpretation>;

export function parseAnyVoiceInterpretation(input: unknown): ParsedAnyInterpretation {
  return toParsed(voiceInterpretationSchema.safeParse(input));
}

function toParsed<T>(result: z.ZodSafeParseResult<T>): Parsed<T> {
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  };
}
