/**
 * Browser entry point of the voice package. Safe to import from client
 * components: no provider code and no keys.
 */
export { createVoiceRecorder, isRecordingSupported } from "./recorder";
export { VOICE_ERROR } from "./errors";
