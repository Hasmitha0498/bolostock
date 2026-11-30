/**
 * Minimal OpenRouter chat call returning strict JSON (json_schema). Google
 * endpoints only, no silent fallback to another provider. Only the transcript
 * and the small catalogue context are sent; no stock, prices or history.
 */
import { VOICE_ERROR, VoicePackageError, isTimeout } from "../errors";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const TIMEOUT_MS = 12_000;

export type LlmRequest = { apiKey: string; model: string; system: string; user: string; schema: Record<string, unknown> };
export type LlmFn = (request: LlmRequest) => Promise<unknown>;

type ChatResponse = {
  choices?: Array<{ message?: { content?: string | null }; finish_reason?: string; error?: { code?: number } }>;
  error?: { code?: number; message?: string };
};

export const openRouterJson: LlmFn = async ({ apiKey, model, system, user, schema }) => {
  const body = {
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
  };
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "BoloStock voice" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) throw new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Understanding the sentence took too long.");
    throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Could not reach the language model.");
  }
  const json = (await res.json().catch(() => null)) as ChatResponse | null;
  if (!res.ok || !json || json.error || json.choices?.[0]?.error) {
    throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, `Language model failed (HTTP ${res.status}).`);
  }
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Language model returned no content.");
  try {
    return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new VoicePackageError(VOICE_ERROR.LLM_FAILED, "Language model returned invalid JSON.");
  }
};
