/**
 * Typed UI state machine for the Make an entry screen.
 * Every state reflects something real: the recorder's own events from the
 * voice package, or the response of the BoloStock server. No fake progress.
 */
import type { VoiceRecorderEvent } from "@/packages/contracts/voice";

export type EntryStatus =
  | "IDLE"
  | "REQUESTING_PERMISSION"
  | "LISTENING"
  | "UPLOADING"
  | "PROCESSING"
  | "READY_FOR_REVIEW"
  | "NEEDS_CLARIFICATION"
  | "ERROR"
  | "CANCELLED"
  | "VOICE_UNAVAILABLE";

export type EntryState = {
  status: EntryStatus;
  /** Server draft to open on the review screen. */
  draftId?: string;
  transcript?: string;
  errorCode?: string;
  message?: string;
};

export type EntryEvent =
  | { type: "VOICE_UNAVAILABLE"; message: string }
  | { type: "RECORDER"; event: VoiceRecorderEvent }
  | { type: "SUBMITTING" }
  | { type: "DRAFT"; draftId: string; ready: boolean; transcript?: string }
  | { type: "FAILED"; code: string; message: string }
  | { type: "CANCEL" }
  | { type: "RESET" };

export const initialEntryState: EntryState = { status: "IDLE" };

export function entryReducer(state: EntryState, event: EntryEvent): EntryState {
  switch (event.type) {
    case "VOICE_UNAVAILABLE":
      if (state.status === "VOICE_UNAVAILABLE" && state.message === event.message) return state;
      return { status: "VOICE_UNAVAILABLE", message: event.message };
    case "RECORDER": {
      const e = event.event;
      switch (e.state) {
        case "IDLE":
          return state.status === "VOICE_UNAVAILABLE" ? state : { status: "IDLE" };
        case "REQUESTING_PERMISSION":
        case "LISTENING":
        case "UPLOADING":
        case "PROCESSING":
          return { status: e.state };
        case "READY":
          // Audio captured; the app now uploads it to the server.
          return { status: "UPLOADING" };
        case "CANCELLED":
          return { status: "CANCELLED" };
        case "ERROR":
          return {
            status: "ERROR",
            errorCode: e.errorCode ?? "RECORDER_ERROR",
            message: messageForRecorderError(e.errorCode, e.message),
          };
      }
      return state;
    }
    case "SUBMITTING":
      return { status: "PROCESSING" };
    case "DRAFT":
      return { status: event.ready ? "READY_FOR_REVIEW" : "NEEDS_CLARIFICATION", draftId: event.draftId, transcript: event.transcript };
    case "FAILED":
      return { status: "ERROR", errorCode: event.code, message: event.message };
    case "CANCEL":
      return { status: "CANCELLED" };
    case "RESET":
      return state.status === "VOICE_UNAVAILABLE" ? state : { status: "IDLE" };
  }
}

export function messageForRecorderError(code?: string, fallback?: string): string {
  switch (code) {
    case "PERMISSION_DENIED":
      return "We can't use your microphone. Allow microphone access in your browser's site settings, then try again. Nothing was saved.";
    case "NO_AUDIO":
      return "We didn't hear anything. Please try again a little closer to the microphone. Nothing was saved.";
    case "UNSUPPORTED_BROWSER":
      return "This browser can't record audio here. Try a recent Chrome, Edge or Safari, or type the entry instead.";
    case "PROVIDER_TIMEOUT":
      return "Voice took too long to respond. Nothing was saved. Please try again.";
    default:
      return fallback ?? "We couldn't catch that. Please try again.";
  }
}

export const STATUS_COPY: Record<EntryStatus, { title: string; detail: string }> = {
  IDLE: { title: "Tap to speak", detail: "Your stock changes only after you confirm." },
  REQUESTING_PERMISSION: { title: "Allow the microphone", detail: "Your browser will ask to use the microphone." },
  LISTENING: { title: "Listening. Tell us what happened.", detail: "Tap again when you're done." },
  UPLOADING: { title: "Sending your recording...", detail: "Nothing is saved yet." },
  PROCESSING: { title: "Checking what you said...", detail: "Nothing is saved yet." },
  READY_FOR_REVIEW: { title: "Ready to check", detail: "Opening the review screen." },
  NEEDS_CLARIFICATION: { title: "A few details need checking", detail: "Opening the review screen." },
  ERROR: { title: "We couldn't catch that. Please try again.", detail: "Nothing was saved." },
  CANCELLED: { title: "Cancelled", detail: "Nothing was saved." },
  VOICE_UNAVAILABLE: { title: "Live voice is not connected yet", detail: "You can type the entry instead. Your stock changes only after you confirm." },
};
