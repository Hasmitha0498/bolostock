"use client";

import { useState } from "react";
import Link from "next/link";
import { Keyboard, LoaderCircle, Mic, MicOff, Square, X } from "lucide-react";
import type { Answer, UnsupportedAnswer } from "@/lib/analytics/questions";
import { AnswerView } from "@/components/insights/answer-view";
import { STATUS_COPY } from "./entry-machine";
import { useVoiceEntry } from "@/components/voice/use-voice-entry";

/**
 * The large recording surface. Its look follows the real recorder state from
 * the voice package. When no voice package is connected it says so plainly.
 */
export function MicPanel({ liveAvailable, unavailableMessage }: { liveAvailable: boolean; unavailableMessage: string }) {
  const [answer, setAnswer] = useState<Answer | UnsupportedAnswer | null>(null);
  const { state, toggle, cancel } = useVoiceEntry({
    liveAvailable,
    unavailableMessage,
    onAnswer: (a) => setAnswer(a as Answer),
  });
  const copy = STATUS_COPY[state.status];
  const unavailable = state.status === "VOICE_UNAVAILABLE";
  const busy = ["REQUESTING_PERMISSION", "UPLOADING", "PROCESSING", "READY_FOR_REVIEW", "NEEDS_CLARIFICATION"].includes(state.status);
  const listening = state.status === "LISTENING";

  return (
    <section aria-labelledby="mic-title" className="space-y-4">
      <div className={`rounded-[1.5rem] p-6 text-center sm:p-8 ${unavailable ? "bg-[#2c5b52]" : "bg-forest"} text-white`}>
        <div className="relative mx-auto flex size-28 items-center justify-center">
          {listening && <span aria-hidden className="listening-ring absolute inset-0 rounded-full bg-white/40" />}
          <button
            type="button"
            onClick={() => void toggle()}
            disabled={unavailable || busy}
            aria-disabled={unavailable || busy}
            aria-describedby="mic-detail"
            aria-label={unavailable ? "Live voice is not connected yet" : listening ? "Stop recording" : "Tap to speak"}
            className="relative flex size-28 items-center justify-center rounded-full bg-white text-forest shadow-lg disabled:cursor-not-allowed disabled:bg-white/80"
          >
            {unavailable ? (
              <MicOff className="size-11" aria-hidden />
            ) : busy ? (
              <LoaderCircle className="size-11 animate-spin" aria-hidden />
            ) : listening ? (
              <Square className="size-10 fill-current" aria-hidden />
            ) : (
              <Mic className="size-12" aria-hidden />
            )}
          </button>
        </div>
        <h2 id="mic-title" className="mt-5 text-2xl font-extrabold" aria-live="polite">
          {state.status === "ERROR" ? STATUS_COPY.ERROR.title : copy.title}
        </h2>
        <p id="mic-detail" className="mx-auto mt-2 max-w-md text-white/90">
          {state.status === "ERROR" || state.status === "VOICE_UNAVAILABLE" ? state.message ?? copy.detail : copy.detail}
        </p>
        {!unavailable && state.status !== "ERROR" && state.status !== "CANCELLED" && (
          <p className="mt-1 text-sm font-semibold text-white/80">Your stock changes only after you confirm.</p>
        )}
        {(listening || state.status === "REQUESTING_PERMISSION") && (
          <button type="button" onClick={cancel} className="btn mt-4 border border-white/60 text-white hover:bg-white/10">
            <X className="size-4" aria-hidden /> Cancel
          </button>
        )}
        {(unavailable || state.status === "ERROR") && (
          <Link href="/entry/manual" className="btn mt-5 bg-white text-forest hover:bg-sage">
            <Keyboard className="size-5" aria-hidden /> Type it in instead
          </Link>
        )}
      </div>
      {answer && <AnswerView answer={answer} />}
    </section>
  );
}
