/**
 * transcript + catalogue context -> VoiceInterpretation (contract v1.0, v1.1 for readiness questions,
 * or v1.2 for bookings, cancellations, recipes and undo).
 * The language model proposes; `applyGuards` enforces the hard rules; the
 * contract's own runtime schema has the last word. Any failure becomes an
 * UNSUPPORTED interpretation or a typed error, never a guess.
 */
import type { VoiceContextV1, VoiceInterpretation, VoiceInterpretationV1, VoiceInterpretationV1_1, VoiceInterpretationV1_2 } from "../../contracts/voice";
import { parseAnyVoiceInterpretation } from "../../contracts/voice-schema";
import { VOICE_ERROR, VoicePackageError } from "./errors";
import { applyGuards } from "./guards";
import { LLM_SCHEMA, SYSTEM_PROMPT, userPrompt } from "./prompt";
import type { LlmFn } from "./providers/openrouter";

const MAX_TRANSCRIPT_CHARS = 1000;

type LlmProposal = {
  intent: VoiceInterpretationV1["intent"] | "BOOK" | "CANCEL_BOOKING" | "SET_RECIPE" | "UNDO";
  status: VoiceInterpretationV1["status"];
  lines: Array<{ spokenProduct: string; productId: string | null; quantity: number | null; unit: string | null; alternatives: string[] }>;
  actorName: string | null;
  serviceReference: string | null;
  wasteReason: string | null;
  correction: VoiceInterpretationV1["correction"] | null;
  question: VoiceInterpretationV1_1["question"] | null;
  bookings?: VoiceInterpretationV1_2["bookings"] | null;
  cancel?: VoiceInterpretationV1_2["cancel"] | null;
  recipe?: { serviceType: string; lines: LlmProposal["lines"] } | null;
  issues: Array<{ code: string; field: string | null; message: string }>;
};

export type InterpretDeps = { llm: LlmFn; apiKey: string; model: string; /** Epoch ms by which the model call must finish. */ deadline?: number };

export function unsupported(base: { requestId: string; transcript: string; locale: string }, code: string, message: string): VoiceInterpretationV1 {
  return { schemaVersion: "1.0", ...base, status: "UNSUPPORTED", intent: "UNKNOWN", lines: [], issues: [{ code, message }] };
}

function isProposal(value: unknown): value is LlmProposal {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.intent === "string" && typeof v.status === "string" && Array.isArray(v.lines) && Array.isArray(v.issues);
}

function toLine(l: LlmProposal["lines"][number]) {
  return {
    spokenProduct: l.spokenProduct ?? "",
    productId: l.productId ?? null,
    quantity: typeof l.quantity === "number" ? l.quantity : null,
    unit: l.unit ?? null,
    ...(l.alternatives?.length ? { alternatives: l.alternatives } : {}),
  };
}

/** Converts the model's flat proposal into the contract shape (dropping nulls the contract treats as absent). */
function toContract(p: LlmProposal, base: { requestId: string; transcript: string; locale: string }): VoiceInterpretation {
  // Provisional version: applyGuards sets the final one ("1.1" only for readiness questions, "1.2" only for bookings, recipes and undo).
  return {
    schemaVersion: "1.2",
    ...base,
    status: p.status,
    intent: p.intent,
    lines: p.lines.map(toLine),
    actorName: p.actorName,
    serviceReference: p.serviceReference,
    wasteReason: p.wasteReason,
    ...(p.correction ? { correction: p.correction } : {}),
    ...(p.question ? { question: p.question } : {}),
    ...(p.intent === "BOOK" ? { bookings: p.bookings ?? [] } : {}),
    ...(p.intent === "CANCEL_BOOKING" && p.cancel ? { cancel: p.cancel } : {}),
    ...(p.intent === "SET_RECIPE" ? { recipe: { serviceType: p.recipe?.serviceType ?? "", lines: (p.recipe?.lines ?? []).map(toLine) } } : {}),
    issues: p.issues.map((i) => ({ code: i.code, message: i.message, ...(i.field ? { field: i.field } : {}) })),
  };
}

export async function interpretTranscript(
  args: { transcript: string; locale: string; context: VoiceContextV1; requestId: string },
  deps: InterpretDeps,
): Promise<VoiceInterpretation> {
  const transcript = args.transcript.trim().slice(0, MAX_TRANSCRIPT_CHARS);
  const base = { requestId: args.requestId, transcript, locale: args.locale };
  if (!transcript) return unsupported(base, "EMPTY_TRANSCRIPT", "We didn't hear any words.");

  let raw: unknown;
  try {
    raw = await deps.llm({ apiKey: deps.apiKey, model: deps.model, system: SYSTEM_PROMPT, user: userPrompt(transcript, args.context), schema: LLM_SCHEMA, deadline: deps.deadline });
  } catch (error) {
    const code = error instanceof VoicePackageError ? error.code : VOICE_ERROR.LLM_FAILED;
    return unsupported(base, code, "We couldn't understand that. Please try again.");
  }
  if (!isProposal(raw)) return unsupported(base, VOICE_ERROR.LLM_FAILED, "We couldn't understand that. Please try again.");

  const guarded = applyGuards(toContract(raw, base), args.context);
  const parsed = parseAnyVoiceInterpretation(guarded);
  if (!parsed.ok) return unsupported(base, "MALFORMED_INTERPRETATION", "We couldn't understand that. Please try again.");
  return parsed.value;
}
