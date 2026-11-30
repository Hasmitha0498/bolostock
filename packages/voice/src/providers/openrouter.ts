/**
 * Minimal OpenRouter chat call returning strict JSON (json_schema). Google
 * endpoints only, no silent fallback to another provider. Only the transcript
 * and the small catalogue context are sent; no stock, prices or history.
 */
import { VOICE_ERROR, VoicePackageError, isTimeout } from "../errors";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/**
 * The same request sometimes sits in the provider's queue for 20-40 s while a
 * normal answer takes 2-5 s (measured: ~60 output tokens, no reasoning tokens,
 * so the delay is queueing, not thinking). Instead of waiting it out, a second
 * identical request is started if the first is still pending after
 * HEDGE_AFTER_MS, and a third after twice that; the first answer wins and the
 * others are aborted. TOTAL_TIMEOUT_MS caps the whole call.
 */
export const HEDGE_AFTER_MS = 4_000;
export const MAX_ATTEMPTS = 3;
export const TOTAL_TIMEOUT_MS = 15_000;

export type LlmRequest = { apiKey: string; model: string; system: string; user: string; schema: Record<string, unknown>; /** Epoch ms by which the call must finish. */ deadline?: number };
export type LlmFn = (request: LlmRequest) => Promise<unknown>;

type ChatResponse = {
  choices?: Array<{ message?: { content?: string | null }; finish_reason?: string; error?: { code?: number } }>;
  error?: { code?: number; message?: string };
};

/** Errors a repeat cannot fix (bad key, bad request): no further attempts are started. */
const FINAL = new WeakSet<object>();

async function attempt(apiKey: string, body: string, signal: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "BoloStock voice" },
      body,
      signal,
    });
  } catch (error) {
    if (isTimeout(error)) throw new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Understanding the sentence took too long.");
    throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Could not reach the language model.");
  }
  const json = (await res.json().catch(() => null)) as ChatResponse | null;
  if (!res.ok || !json || json.error || json.choices?.[0]?.error) {
    const error = new VoicePackageError(VOICE_ERROR.LLM_FAILED, `Language model failed (HTTP ${res.status}).`);
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) FINAL.add(error);
    throw error;
  }
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Language model returned no content.");
  try {
    return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Language model returned invalid JSON.");
  }
}

/** Runs up to MAX_ATTEMPTS staggered copies of one call; resolves with the first success. */
export function hedged<T>(run: (signal: AbortSignal) => Promise<T>, opts = { hedgeAfterMs: HEDGE_AFTER_MS, maxAttempts: MAX_ATTEMPTS, totalTimeoutMs: TOTAL_TIMEOUT_MS }): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const controllers: AbortController[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let pending = 0;
    let settled = false;
    let lastError: unknown = null;
    const finish = () => {
      settled = true;
      timers.forEach(clearTimeout);
      controllers.forEach((c) => c.abort());
    };
    const start = () => {
      if (settled || controllers.length >= opts.maxAttempts) return;
      const controller = new AbortController();
      controllers.push(controller);
      pending++;
      if (controllers.length < opts.maxAttempts) timers.push(setTimeout(start, opts.hedgeAfterMs));
      run(controller.signal).then(
        (value) => {
          if (settled) return;
          finish();
          resolve(value);
        },
        (error) => {
          pending--;
          if (settled) return;
          lastError = error;
          if (error && typeof error === "object" && FINAL.has(error)) {
            finish();
            reject(error);
            return;
          }
          // A fast failure (bad gateway, invalid JSON) starts the next attempt now.
          if (controllers.length < opts.maxAttempts) start();
          else if (pending === 0) {
            finish();
            reject(lastError);
          }
        },
      );
    };
    timers.push(
      setTimeout(() => {
        if (settled) return;
        finish();
        reject(new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Understanding the sentence took too long."));
      }, opts.totalTimeoutMs),
    );
    start();
  });
}

export const openRouterJson: LlmFn = async ({ apiKey, model, system, user, schema, deadline }) => {
  const totalTimeoutMs = Math.min(TOTAL_TIMEOUT_MS, deadline ? deadline - Date.now() : TOTAL_TIMEOUT_MS);
  if (totalTimeoutMs < 1_000) throw new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Understanding the sentence took too long.");
  const body = JSON.stringify({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: 0,
    max_tokens: 2000,
    reasoning: { effort: "low", exclude: true },
    response_format: { type: "json_schema", json_schema: { name: "voice_interpretation", strict: true, schema } },
    provider: { only: ["google-vertex", "google-ai-studio"], allow_fallbacks: false, require_parameters: true },
  });
  return hedged((signal) => attempt(apiKey, body, signal), { hedgeAfterMs: HEDGE_AFTER_MS, maxAttempts: MAX_ATTEMPTS, totalTimeoutMs });
};
