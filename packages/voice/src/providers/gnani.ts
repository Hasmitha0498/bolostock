/**
 * Gnani Prisma v3.0 speech-to-text over REST (api.vachana.ai). One request per
 * recording; the audio is sent once and never stored or logged.
 * Request shape verified in earlier projects: multipart `audio_file` (WAV),
 * `model`, `language_code`; header `X-API-Key-ID`; reply `{ success, transcript }`.
 */
import { VOICE_ERROR, VoicePackageError, isTimeout } from "../errors";

export const GNANI_STT_URL = "https://api.vachana.ai/stt/v3";
export const GNANI_STT_MODEL = "prisma-v3.0";
const ATTEMPT_TIMEOUT_MS = 9_000;
/** Formats the REST endpoint decodes. Chrome's default webm is not one of them. */
export const GNANI_AUDIO_TYPES = ["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3", "audio/flac", "audio/ogg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac"];

const EXTENSIONS: Record<string, string> = {
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/mpeg": "mp3", "audio/mp3": "mp3",
  "audio/flac": "flac", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac",
};

export type SttOptions = { apiKey: string; locale: string; mimeType: string; requestId: string; keywords?: string[]; /** Epoch ms by which the call must finish. */ deadline?: number };
export type SttFn = (audio: Uint8Array, options: SttOptions) => Promise<string>;

export const gnaniTranscribe: SttFn = async (audio, options) => {
  const mime = options.mimeType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[mime];
  if (!extension) throw new VoicePackageError(VOICE_ERROR.UNSUPPORTED_AUDIO_FORMAT, `Audio type ${mime || "unknown"} is not supported.`);

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = options.deadline ? options.deadline - Date.now() : ATTEMPT_TIMEOUT_MS;
    if (left < 500) throw new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Speech-to-text took too long.");
    const form = new FormData();
    form.append("audio_file", new Blob([audio as BlobPart], { type: mime }), `audio.${extension}`);
    form.append("model", GNANI_STT_MODEL);
    form.append("language_code", options.locale);
    if (options.keywords?.length) form.append("keywords", JSON.stringify(options.keywords));
    try {
      const res = await fetch(GNANI_STT_URL, {
        method: "POST",
        headers: { "X-API-Key-ID": options.apiKey, "X-API-Request-ID": `bolo_${options.requestId.slice(0, 40)}` },
        body: form,
        signal: AbortSignal.timeout(Math.min(ATTEMPT_TIMEOUT_MS, left)),
      });
      if (res.status >= 500 && attempt === 1) {
        lastError = new Error(`stt http ${res.status}`);
        continue;
      }
      if (!res.ok) throw new VoicePackageError(VOICE_ERROR.STT_FAILED, `Speech-to-text failed (HTTP ${res.status}).`);
      const data = (await res.json().catch(() => null)) as { success?: boolean; transcript?: string } | null;
      if (!data || data.success === false) throw new VoicePackageError(VOICE_ERROR.STT_FAILED, "Speech-to-text returned no result.");
      return (data.transcript ?? "").trim();
    } catch (error) {
      if (error instanceof VoicePackageError) throw error;
      if (isTimeout(error)) throw new VoicePackageError(VOICE_ERROR.PROVIDER_TIMEOUT, "Speech-to-text took too long.");
      lastError = error;
      if (attempt === 2) break;
    }
  }
  throw new VoicePackageError(VOICE_ERROR.STT_FAILED, `Speech-to-text failed: ${lastError instanceof Error ? lastError.message : "unknown error"}.`);
};
