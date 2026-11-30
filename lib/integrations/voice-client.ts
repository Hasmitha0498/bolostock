"use client";

import type { VoiceRecorderController, VoiceRecorderOptions } from "@/packages/contracts/voice";

/**
 * THE ONE PLUG POINT FOR SATISH'S VOICE PACKAGE (browser side).
 *
 * Today there is no recorder, so the microphone shows "Live voice is not
 * connected yet". BoloStock does not implement its own speech recognition.
 *
 * After merging `packages/voice`, replace the body with:
 *
 *   import { createVoiceRecorder } from "@/packages/voice/src";
 *   return createVoiceRecorder(options);
 *
 * The recorder must emit the contract states (IDLE, REQUESTING_PERMISSION,
 * LISTENING, UPLOADING, PROCESSING, READY with `audio`, ERROR, CANCELLED).
 * The entry screen uploads READY audio to /api/voice/interpret.
 */
export function createBrowserRecorder(options: VoiceRecorderOptions): VoiceRecorderController | null {
  void options;
  return null;
}

export const RECORDER_LIMITS: VoiceRecorderOptions = {
  maxDurationMs: 30_000,
  maxBytes: 5 * 1024 * 1024,
  preferredMimeTypes: ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"],
};
