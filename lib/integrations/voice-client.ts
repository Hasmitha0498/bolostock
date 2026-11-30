"use client";

import type { VoiceRecorderController, VoiceRecorderOptions } from "@/packages/contracts/voice";
import { createVoiceRecorder } from "@/packages/voice/src/client";

/**
 * THE ONE PLUG POINT FOR SATISH'S VOICE PACKAGE (browser side).
 *
 * Records 16 kHz mono WAV with an AudioWorklet and emits the contract states
 * (IDLE, REQUESTING_PERMISSION, LISTENING, PROCESSING, READY with `audio`,
 * ERROR, CANCELLED). The entry screen uploads READY audio to /api/voice/interpret.
 */
export function createBrowserRecorder(options: VoiceRecorderOptions): VoiceRecorderController | null {
  return createVoiceRecorder(options);
}

export const RECORDER_LIMITS: VoiceRecorderOptions = {
  maxDurationMs: 30_000,
  maxBytes: 5 * 1024 * 1024,
  preferredMimeTypes: ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"],
};
