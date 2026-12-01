import "server-only";
import { randomUUID } from "node:crypto";
import { answerQuestion, unsupportedAnswer, type Answer, type UnsupportedAnswer } from "@/lib/analytics/questions";
import type { Db } from "@/lib/db/client";
import { loadCatalog, loadEmployees, loadServices } from "@/lib/ledger/catalog";
import { prepareDraft } from "@/lib/ledger/prepare";
import { prepareUndoDraft } from "@/lib/ledger/reverse";
import type { DraftInput, UndoDraft, ValidatedDraft } from "@/lib/ledger/types";
import { knownServiceTypes, prepareBookingDraft, prepareCancelDraft, prepareRecipeDraft } from "@/lib/plan/prepare";
import type { BookingDraftInput, CancelDraftInput, PlanDraft, RecipeDraftInput } from "@/lib/plan/types";
import type { VoiceContextV1, VoiceEngine, VoiceInterpretation } from "@/packages/contracts/voice";
import { parseAnyVoiceInterpretation } from "@/packages/contracts/voice-schema";
import { VOICE_LOCALE, buildVoiceContext } from "./voice-context";
import { voiceEngine } from "./voice-engine";

/**
 * The application's only adapter to the voice package.
 *
 *   audio or transcript -> Satish's interpreter -> VoiceInterpretation
 *   -> runtime schema check -> prepareDraft() (same validation as every input),
 *      or prepareBookingDraft() / prepareCancelDraft() / prepareRecipeDraft() for plan changes,
 *      or prepareUndoDraft() to undo the last stock update
 *   -> review screen. Nothing here ever commits stock or changes the plan.
 */

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const INTERPRET_TIMEOUT_MS = 20_000;

export type VoiceMode = "LIVE" | "SIMULATOR" | "UNAVAILABLE";

export type VoiceStatusInfo = {
  mode: VoiceMode;
  live: { available: boolean; reason: string | null; provider: string | null };
  simulatorEnabled: boolean;
  locale: string;
  message: string;
};

export class VoiceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The labelled development simulator is on in development and off in production unless explicitly enabled. */
export function simulatorEnabled(): boolean {
  const flag = process.env.VOICE_SIMULATOR?.toLowerCase();
  if (flag === "on" || flag === "true") return true;
  if (flag === "off" || flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export async function getVoiceStatus(): Promise<VoiceStatusInfo> {
  let live: VoiceStatusInfo["live"] = { available: false, reason: "VOICE_PACKAGE_NOT_INSTALLED", provider: null };
  if (voiceEngine) {
    try {
      const a = await voiceEngine.getVoiceAvailability();
      live = { available: a.available, reason: a.available ? null : a.reason ?? "PROVIDER_NOT_CONFIGURED", provider: a.provider ?? null };
    } catch {
      live = { available: false, reason: "AVAILABILITY_CHECK_FAILED", provider: null };
    }
  }
  const sim = simulatorEnabled();
  const mode: VoiceMode = live.available ? "LIVE" : sim ? "SIMULATOR" : "UNAVAILABLE";
  return {
    mode,
    live,
    simulatorEnabled: sim,
    locale: VOICE_LOCALE,
    message: live.available
      ? "Live voice is ready."
      : live.reason === "PROVIDER_NOT_CONFIGURED"
        ? "Voice key not set on this server. You can type your entry instead."
        : "Voice isn't switched on here yet. You can type your entry instead.",
  };
}

export async function getVoiceContext(db: Db, sessionId: string): Promise<VoiceContextV1> {
  const [products, employees, services, serviceTypes] = [
    await loadCatalog(db, sessionId),
    await loadEmployees(db, sessionId),
    await loadServices(db, sessionId),
    await knownServiceTypes(db, sessionId),
  ];
  return buildVoiceContext({ products, employees, serviceReferences: services.map((x) => x.reference), serviceTypes });
}

/** Converts the voice contract into the host's own draft input. No values are invented. */
export function interpretationToDraftInput(v: VoiceInterpretation, source: "VOICE" | "SIMULATOR"): DraftInput {
  if (v.intent !== "CONSUME" && v.intent !== "RECEIVE" && v.intent !== "WASTE" && v.intent !== "CORRECT") {
    throw new VoiceError("NOT_A_STOCK_ENTRY", "This is not a stock entry.", 400);
  }
  return {
    intent: v.intent,
    source,
    transcript: v.transcript,
    requestId: v.requestId,
    actorName: v.actorName ?? null,
    serviceReference: v.serviceReference ?? null,
    wasteReason: v.wasteReason ?? null,
    lines: v.lines.map((l) => ({
      spokenProduct: l.spokenProduct,
      productId: l.productId,
      quantity: l.quantity,
      unit: l.unit,
      alternatives: l.alternatives,
    })),
    correction:
      v.intent === "CORRECT"
        ? {
            targetReference: v.correction?.targetReference ?? v.serviceReference ?? null,
            spokenProduct: v.correction?.spokenProduct ?? v.lines[0]?.spokenProduct ?? null,
            productId: v.lines[0]?.productId ?? null,
            oldQuantity: v.correction?.oldQuantity ?? null,
            newQuantity: v.correction?.newQuantity ?? null,
            unit: v.correction?.unit ?? v.lines[0]?.unit ?? null,
          }
        : null,
    voiceIssues: v.issues,
  };
}

/** Converts a spoken booking into the host's plan draft input. Times stay as heard; the host resolves them. */
export function interpretationToBookingInput(v: VoiceInterpretation, source: "VOICE" | "SIMULATOR"): BookingDraftInput {
  return {
    kind: "BOOK",
    source,
    transcript: v.transcript,
    requestId: v.requestId,
    bookings: ("bookings" in v ? (v.bookings ?? []) : []).map((b) => ({
      serviceType: b.serviceType,
      day: b.day,
      time: b.time,
      meridiem: b.meridiem ?? null,
      spokenTime: b.spokenTime,
    })),
    voiceIssues: v.issues,
  };
}

export function interpretationToCancelInput(v: VoiceInterpretation, source: "VOICE" | "SIMULATOR"): CancelDraftInput {
  const c = ("cancel" in v ? v.cancel : undefined) ?? {};
  return {
    kind: "CANCEL_BOOKING",
    source,
    transcript: v.transcript,
    requestId: v.requestId,
    cancel: { reference: c.reference ?? v.serviceReference ?? null, time: c.time ?? null, meridiem: c.meridiem ?? null, serviceType: c.serviceType ?? null, day: c.day ?? null },
    voiceIssues: v.issues,
  };
}

/** Converts a spoken recipe into the host's plan draft input. Products and amounts are checked like stock lines. */
export function interpretationToRecipeInput(v: VoiceInterpretation, source: "VOICE" | "SIMULATOR"): RecipeDraftInput {
  const recipe = "recipe" in v ? v.recipe : undefined;
  return {
    kind: "SET_RECIPE",
    source,
    transcript: v.transcript,
    requestId: v.requestId,
    recipe: {
      serviceType: recipe?.serviceType ?? "",
      lines: (recipe?.lines ?? []).map((l) => ({
        spokenProduct: l.spokenProduct,
        productId: l.productId,
        quantity: l.quantity,
        unit: l.unit,
        alternatives: l.alternatives,
      })),
    },
    voiceIssues: v.issues,
  };
}

export type InterpretResult =
  | { kind: "DRAFT"; interpretation: VoiceInterpretation; draft: ValidatedDraft | PlanDraft | UndoDraft }
  | { kind: "ANSWER"; interpretation: VoiceInterpretation; answer: Answer }
  | { kind: "UNSUPPORTED"; interpretation: VoiceInterpretation; answer: UnsupportedAnswer; message: string };

/** Plain words for why nothing happened. Always says that nothing was saved. */
function unsupportedMessage(code?: string): string {
  switch (code) {
    case "PROVIDER_TIMEOUT":
      return "That took longer than usual to understand. Nothing was saved. Please try again.";
    case "NO_AUDIO":
    case "EMPTY_TRANSCRIPT":
      return "We didn't hear any words. Nothing was saved. Please try again, a little closer to the microphone.";
    default:
      return "We couldn't catch that. Nothing was saved. Try again, or type it instead.";
  }
}

/** Routes a validated interpretation to the ordinary draft or question services. */
export async function handleInterpretation(db: Db, sessionId: string, raw: unknown, source: "VOICE" | "SIMULATOR"): Promise<InterpretResult> {
  const parsed = parseAnyVoiceInterpretation(raw);
  if (!parsed.ok) {
    throw new VoiceError("MALFORMED_INTERPRETATION", "We couldn't catch that. Please try again.", 422);
  }
  const v = parsed.value;
  if (v.status === "UNSUPPORTED" || v.intent === "UNKNOWN" || (v.intent === "ASK" && !v.question)) {
    return { kind: "UNSUPPORTED", interpretation: v, answer: unsupportedAnswer(), message: unsupportedMessage(v.issues?.[0]?.code) };
  }
  if (v.intent === "BOOK") return { kind: "DRAFT", interpretation: v, draft: await prepareBookingDraft(db, sessionId, interpretationToBookingInput(v, source)) };
  if (v.intent === "CANCEL_BOOKING") return { kind: "DRAFT", interpretation: v, draft: await prepareCancelDraft(db, sessionId, interpretationToCancelInput(v, source)) };
  if (v.intent === "SET_RECIPE") return { kind: "DRAFT", interpretation: v, draft: await prepareRecipeDraft(db, sessionId, interpretationToRecipeInput(v, source)) };
  if (v.intent === "UNDO") {
    const draft = await prepareUndoDraft(db, sessionId, { kind: "UNDO", source, transcript: v.transcript, requestId: v.requestId });
    if (draft) return { kind: "DRAFT", interpretation: v, draft };
    const message = "There's nothing to undo. Nothing was changed.";
    return { kind: "UNSUPPORTED", interpretation: v, answer: { supported: false, title: "Nothing to undo", answer: message, examples: [] }, message };
  }
  if (v.intent === "ASK") {
    const q = v.question!;
    const answer = await answerQuestion(db, sessionId, {
      kind: q.kind,
      productId: q.productId ?? null,
      period: q.period ?? null,
      serviceType: "serviceType" in q ? (q.serviceType ?? null) : null,
      count: "count" in q ? (q.count ?? null) : null,
    });
    return { kind: "ANSWER", interpretation: v, answer };
  }
  const draft = await prepareDraft(db, sessionId, interpretationToDraftInput(v, source));
  return { kind: "DRAFT", interpretation: v, draft };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new VoiceError("PROVIDER_TIMEOUT", "Voice took too long to respond. Nothing was saved. Please try again.", 504)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

async function requireLiveEngine(engine: VoiceEngine | null) {
  if (!engine) throw new VoiceError("VOICE_UNAVAILABLE", "Live voice is not connected yet. Nothing was saved.", 503);
  const a = await engine.getVoiceAvailability();
  if (!a.available) throw new VoiceError("VOICE_UNAVAILABLE", "Live voice is not available right now. Nothing was saved.", 503);
  return engine;
}

/** Any failure inside the voice package becomes a clear, safe error. Stock is never touched. */
async function callEngine(run: () => Promise<VoiceInterpretation>, timeoutMs: number): Promise<VoiceInterpretation> {
  try {
    return await withTimeout(run(), timeoutMs);
  } catch (error) {
    if (error instanceof VoiceError) throw error;
    console.error("[voice] provider error", error instanceof Error ? error.message : error);
    throw new VoiceError("PROVIDER_ERROR", "Voice couldn't process that right now. Nothing was saved. Please try again or type your entry.", 502);
  }
}

/** Test seam: lets contract tests stand in for the voice package. Production uses `voiceEngine`. */
export type EngineOptions = { engine?: VoiceEngine | null; timeoutMs?: number };

export async function interpretAudioRequest(
  db: Db,
  sessionId: string,
  args: { audio: Uint8Array; mimeType: string; requestId?: string; locale?: string },
  opts: EngineOptions = {},
): Promise<InterpretResult> {
  if (args.audio.byteLength === 0) throw new VoiceError("NO_AUDIO", "We didn't hear anything. Nothing was saved. Please try again.", 400);
  if (args.audio.byteLength > MAX_AUDIO_BYTES) throw new VoiceError("AUDIO_TOO_LARGE", "That recording is too long. Please keep it short.", 413);
  const engine = await requireLiveEngine(opts.engine === undefined ? voiceEngine : opts.engine);
  const context = await getVoiceContext(db, sessionId);
  const result = await callEngine(
    () => engine.interpretAudio({ audio: args.audio, mimeType: args.mimeType, locale: args.locale ?? VOICE_LOCALE, context, requestId: args.requestId ?? randomUUID() }),
    opts.timeoutMs ?? INTERPRET_TIMEOUT_MS,
  );
  return handleInterpretation(db, sessionId, result, "VOICE");
}

export async function interpretTextRequest(
  db: Db,
  sessionId: string,
  args: { transcript: string; requestId?: string; locale?: string },
  opts: EngineOptions = {},
): Promise<InterpretResult> {
  const engine = await requireLiveEngine(opts.engine === undefined ? voiceEngine : opts.engine);
  const context = await getVoiceContext(db, sessionId);
  const result = await callEngine(
    () => engine.interpretText({ transcript: args.transcript, locale: args.locale ?? VOICE_LOCALE, context, requestId: args.requestId ?? randomUUID() }),
    opts.timeoutMs ?? INTERPRET_TIMEOUT_MS,
  );
  return handleInterpretation(db, sessionId, result, "VOICE");
}
