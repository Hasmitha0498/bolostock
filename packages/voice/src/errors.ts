/**
 * Stable error codes for the voice package. The website maps these to plain
 * English, so the strings never change once released.
 */
export const VOICE_ERROR = {
  /** Browser: the person (or the browser) refused microphone access. */
  PERMISSION_DENIED: "PERMISSION_DENIED",
  /** Browser: no microphone, or the recording was empty or silent. */
  NO_AUDIO: "NO_AUDIO",
  /** Browser: no getUserMedia / AudioWorklet support, or an insecure (http) page. */
  UNSUPPORTED_BROWSER: "UNSUPPORTED_BROWSER",
  /** Browser: the recording hit the size limit. */
  AUDIO_TOO_LARGE: "AUDIO_TOO_LARGE",
  /** Server: a provider did not answer in time. */
  PROVIDER_TIMEOUT: "PROVIDER_TIMEOUT",
  /** Server: GNANI_API_KEY or OPENROUTER_API_KEY is not set. */
  PROVIDER_NOT_CONFIGURED: "PROVIDER_NOT_CONFIGURED",
  /** Server: speech-to-text failed (HTTP error or unreadable reply). */
  STT_FAILED: "STT_FAILED",
  /** Server: the language model failed or returned something unusable. */
  LLM_FAILED: "LLM_FAILED",
  /** Server: the audio format is not one the speech provider accepts. */
  UNSUPPORTED_AUDIO_FORMAT: "UNSUPPORTED_AUDIO_FORMAT",
} as const;

export type VoiceErrorCode = (typeof VOICE_ERROR)[keyof typeof VOICE_ERROR];

/** Thrown by the server entry points. The host turns `code` into a stable HTTP error. */
export class VoicePackageError extends Error {
  constructor(
    readonly code: VoiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "VoicePackageError";
  }
}

/** True for errors caused by an abort or timeout signal. */
export function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}
