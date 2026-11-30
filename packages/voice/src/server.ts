/**
 * Server entry point of the voice package. Import only from server code
 * (lib/integrations/voice-engine.ts): it reads provider keys.
 */
import "server-only";
import type { InterpretAudioArgs, InterpretTextArgs, VoiceAvailability, VoiceEngine, VoiceInterpretationV1 } from "../../contracts/voice";
import { STT_PROVIDER, readConfig } from "./config";
import { VOICE_ERROR, VoicePackageError } from "./errors";
import { interpretTranscript, unsupported } from "./interpreter";
import { gnaniTranscribe, type SttFn } from "./providers/gnani";
import { openRouterJson, type LlmFn } from "./providers/openrouter";

export { VOICE_ERROR, VoicePackageError } from "./errors";

/** Swappable for tests; production uses Gnani and OpenRouter. */
export const providers: { stt: SttFn; llm: LlmFn } = { stt: gnaniTranscribe, llm: openRouterJson };

const LOCALES = ["en-IN"];

export function getVoiceAvailability(): VoiceAvailability {
  const config = readConfig();
  if (!config.gnaniKey || !config.openRouterKey) {
    return { available: false, reason: VOICE_ERROR.PROVIDER_NOT_CONFIGURED, provider: STT_PROVIDER, locales: LOCALES };
  }
  return { available: true, provider: `${STT_PROVIDER} + ${config.llmModel}`, locales: LOCALES };
}

function requireKeys() {
  const config = readConfig();
  if (!config.gnaniKey || !config.openRouterKey) {
    throw new VoicePackageError(VOICE_ERROR.PROVIDER_NOT_CONFIGURED, "Voice provider keys are not set.");
  }
  return { ...config, gnaniKey: config.gnaniKey, openRouterKey: config.openRouterKey };
}

async function toBytes(audio: InterpretAudioArgs["audio"]): Promise<Uint8Array> {
  if (audio instanceof Uint8Array) return audio;
  if (audio instanceof ArrayBuffer) return new Uint8Array(audio);
  return new Uint8Array(await audio.arrayBuffer());
}

export async function interpretText(args: InterpretTextArgs): Promise<VoiceInterpretationV1> {
  const config = requireKeys();
  return interpretTranscript(args, { llm: providers.llm, apiKey: config.openRouterKey, model: config.llmModel });
}

export async function interpretAudio(args: InterpretAudioArgs): Promise<VoiceInterpretationV1> {
  const config = requireKeys();
  const audio = await toBytes(args.audio);
  if (audio.byteLength <= 44) return unsupported({ requestId: args.requestId, transcript: "", locale: args.locale }, VOICE_ERROR.NO_AUDIO, "The recording was empty. Please try again.");
  const keywords = config.sttKeywords ? args.context.products.flatMap((p) => p.aliases).slice(0, 50) : undefined;
  const empty = { requestId: args.requestId, transcript: "", locale: args.locale };
  let transcript: string;
  try {
    transcript = await providers.stt(audio, {
      apiKey: config.gnaniKey,
      locale: args.locale || "en-IN",
      mimeType: args.mimeType,
      requestId: args.requestId,
      keywords,
    });
  } catch (error) {
    // Reported as an UNSUPPORTED interpretation with a stable issue code, so the
    // host shows "try again" and nothing is saved.
    const code = error instanceof VoicePackageError ? error.code : VOICE_ERROR.STT_FAILED;
    return unsupported(empty, code, "We couldn't hear that clearly. Please try again.");
  }
  if (!transcript) return unsupported(empty, VOICE_ERROR.NO_AUDIO, "We didn't hear any words. Please try again.");
  return interpretTranscript({ ...args, transcript }, { llm: providers.llm, apiKey: config.openRouterKey, model: config.llmModel });
}

/** Type check: this module satisfies the host's engine surface. */
export const engine: VoiceEngine = { interpretAudio, interpretText, getVoiceAvailability };
