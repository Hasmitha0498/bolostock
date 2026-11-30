/**
 * BoloStock voice package. Code is split so keys can never reach a browser bundle:
 *   - browser: `@/packages/voice/src/client` (createVoiceRecorder)
 *   - server:  `@/packages/voice/src/server` (interpretAudio, interpretText, getVoiceAvailability)
 * This file only re-exports shared types and error codes.
 */
export type {
  InterpretAudioArgs,
  InterpretTextArgs,
  VoiceAvailability,
  VoiceContextV1,
  VoiceInterpretationV1,
  VoiceRecorderController,
  VoiceRecorderOptions,
} from "../../contracts/voice";
export { VOICE_ERROR, type VoiceErrorCode } from "./errors";
