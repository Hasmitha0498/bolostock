import "server-only";
import type { VoiceEngine } from "@/packages/contracts/voice";

/**
 * THE ONE PLUG POINT FOR SATISH'S VOICE PACKAGE (server side).
 *
 * Today no speech engine is connected, so live voice reports "unavailable"
 * and the rest of the app keeps working.
 *
 * After merging `packages/voice`, replace the line below with:
 *
 *   import * as satishVoice from "@/packages/voice/src";
 *   export const voiceEngine: VoiceEngine | null = satishVoice;
 *
 * Nothing else in the database, ledger or screens needs to change.
 */
export const voiceEngine: VoiceEngine | null = null;
