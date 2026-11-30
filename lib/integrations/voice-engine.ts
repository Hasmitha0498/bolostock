import "server-only";
import type { VoiceEngine } from "@/packages/contracts/voice";
import { engine } from "@/packages/voice/src/server";

/**
 * THE ONE PLUG POINT FOR SATISH'S VOICE PACKAGE (server side).
 *
 * Gnani speech-to-text plus an OpenRouter language model, behind the frozen
 * VoiceEngine contract. Without GNANI_API_KEY and OPENROUTER_API_KEY it reports
 * PROVIDER_NOT_CONFIGURED and the rest of the app keeps working.
 */
export const voiceEngine: VoiceEngine | null = engine;
