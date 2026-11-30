"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useRouter } from "next/navigation";
import type { VoiceRecorderController } from "@/packages/contracts/voice";
import { createBrowserRecorder, RECORDER_LIMITS } from "@/lib/integrations/voice-client";
import { entryReducer, initialEntryState, type EntryState } from "@/components/entry/entry-machine";
import type { ClientResult } from "@/lib/client/api";

type InterpretResponse =
  | { kind: "DRAFT"; draft: { draftId: string; status: "READY" | "NEEDS_CLARIFICATION"; transcript: string | null } }
  | { kind: "ANSWER"; answer: unknown }
  | { kind: "UNSUPPORTED"; message: string };

/**
 * Connects the microphone UI to the voice package's recorder and to the
 * server. The recorder's real events drive the visible state.
 */
export function useVoiceEntry(opts: { liveAvailable: boolean; unavailableMessage: string; onAnswer?: (answer: unknown) => void }) {
  const { liveAvailable, unavailableMessage, onAnswer } = opts;
  const [state, dispatch] = useReducer(entryReducer, liveAvailable, (live): EntryState =>
    live ? initialEntryState : { status: "VOICE_UNAVAILABLE", message: unavailableMessage },
  );
  const recorderRef = useRef<VoiceRecorderController | null>(null);
  const onAnswerRef = useRef(onAnswer);
  const router = useRouter();

  useEffect(() => {
    onAnswerRef.current = onAnswer;
  }, [onAnswer]);

  const upload = useCallback(
    async (audio: Blob, mimeType: string) => {
      dispatch({ type: "SUBMITTING" });
      const form = new FormData();
      form.append("audio", audio, "entry");
      form.append("mimeType", mimeType);
      form.append("requestId", crypto.randomUUID());
      let result: ClientResult<InterpretResponse>;
      try {
        const res = await fetch("/api/voice/interpret", { method: "POST", body: form, credentials: "same-origin" });
        result = (await res.json()) as ClientResult<InterpretResponse>;
      } catch {
        dispatch({ type: "FAILED", code: "NETWORK_ERROR", message: "We couldn't reach BoloStock. Nothing was saved. Please try again." });
        return;
      }
      if (!result.ok) {
        dispatch({ type: "FAILED", code: result.error.code, message: result.error.message });
        return;
      }
      const data = result.data;
      if (data.kind === "DRAFT") {
        dispatch({ type: "DRAFT", draftId: data.draft.draftId, ready: data.draft.status === "READY", transcript: data.draft.transcript ?? undefined });
        router.push(`/entry/review/${data.draft.draftId}`);
      } else if (data.kind === "ANSWER") {
        dispatch({ type: "RESET" });
        onAnswerRef.current?.(data.answer);
      } else {
        dispatch({ type: "FAILED", code: "UNSUPPORTED", message: data.message });
      }
    },
    [router],
  );

  useEffect(() => {
    if (!liveAvailable) return;
    const recorder = createBrowserRecorder(RECORDER_LIMITS);
    if (!recorder) {
      dispatch({ type: "VOICE_UNAVAILABLE", message: unavailableMessage });
      return;
    }
    recorderRef.current = recorder;
    const unsubscribe = recorder.subscribe((event) => {
      dispatch({ type: "RECORDER", event });
      if (event.state === "READY" && event.audio) void upload(event.audio, event.mimeType ?? event.audio.type);
    });
    return () => {
      unsubscribe();
      recorder.cancel();
      recorder.dispose();
      recorderRef.current = null;
    };
  }, [liveAvailable, unavailableMessage, upload]);

  const toggle = useCallback(async () => {
    const r = recorderRef.current;
    if (!r) return;
    if (state.status === "LISTENING") await r.stop();
    else if (["IDLE", "ERROR", "CANCELLED"].includes(state.status)) await r.start();
  }, [state.status]);

  const cancel = useCallback(() => {
    recorderRef.current?.cancel();
    dispatch({ type: "CANCEL" });
  }, []);

  return { state: state as EntryState, toggle, cancel, reset: () => dispatch({ type: "RESET" }) };
}
