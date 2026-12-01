"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Keyboard, LoaderCircle, Mic, MicOff, Send, Square, X } from "lucide-react";
import type { Answer, UnsupportedAnswer } from "@/lib/analytics/questions";
import { AnswerView } from "@/components/insights/answer-view";
import { STATUS_COPY } from "@/components/entry/entry-machine";
import { useVoiceEntry } from "./use-voice-entry";
import { ASSISTANT_EXAMPLES } from "./assistant-examples";

type Ctx = { open: (prefill?: string) => void };
const AssistantContext = createContext<Ctx>({ open: () => {} });

/** Opens the "Talk to BoloStock" panel from anywhere, optionally with a sentence ready to send. */
export function useAssistant() {
  return useContext(AssistantContext);
}

type VoiceStatus = { live: boolean; message: string };

/**
 * One assistant for the whole app. Speech and typed words go through the same path:
 * understood on the server, shown back on the review screen, saved only after Confirm.
 * Opening /demo?say=... prepares a sentence without sending it.
 */
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [prefill, setPrefill] = useState("");
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  const pathname = usePathname();

  const open = useCallback((text?: string) => {
    setPrefill(text ?? "");
    setOpen(true);
  }, []);

  useEffect(() => {
    if (isOpen && !dialog.current?.open) dialog.current?.showModal();
    if (!isOpen && dialog.current?.open) dialog.current.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || voice) return;
    fetch("/api/voice/status", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((j) => setVoice({ live: Boolean(j?.data?.live?.available), message: j?.data?.message ?? "Voice isn't available right now." }))
      .catch(() => setVoice({ live: false, message: "Voice isn't available right now." }));
  }, [isOpen, voice]);

  // A sentence prepared by a link (for example from the landing page).
  useEffect(() => {
    const say = new URLSearchParams(window.location.search).get("say");
    if (say) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opening once from the URL on arrival
      open(say.slice(0, 200));
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [open]);

  // Moving to another screen (for example the review screen) closes the panel. Not on first load,
  // so a sentence prepared by a link stays open.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setOpen(false);
  }, [pathname]);

  return (
    <AssistantContext.Provider value={{ open }}>
      {children}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="assistant-title"
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[1.5rem] bg-surface p-0 text-charcoal shadow-2xl backdrop:bg-charcoal/40 sm:m-auto sm:max-w-xl sm:rounded-[1.5rem]"
        data-testid="assistant"
      >
        {isOpen && (voice ? <AssistantBody key={String(voice.live)} voice={voice} prefill={prefill} onClose={() => setOpen(false)} /> : <Loading />)}
      </dialog>
    </AssistantContext.Provider>
  );
}

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 p-10 text-muted-strong">
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> Getting ready...
    </div>
  );
}

function AssistantBody({ voice, prefill, onClose }: { voice: VoiceStatus; prefill: string; onClose: () => void }) {
  const [text, setText] = useState(prefill);
  const [answer, setAnswer] = useState<Answer | UnsupportedAnswer | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { state, toggle, cancel, submitText } = useVoiceEntry({
    liveAvailable: voice.live,
    unavailableMessage: voice.message,
    onAnswer: (a) => setAnswer(a as Answer),
  });
  const copy = STATUS_COPY[state.status];
  const unavailable = state.status === "VOICE_UNAVAILABLE";
  const busy = ["REQUESTING_PERMISSION", "UPLOADING", "PROCESSING", "READY_FOR_REVIEW", "NEEDS_CLARIFICATION"].includes(state.status);
  const listening = state.status === "LISTENING";

  useEffect(() => {
    if (prefill) input.current?.focus();
  }, [prefill]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setAnswer(null);
    void submitText(text);
  };

  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="assistant-title" className="text-xl font-extrabold">
            Talk to BoloStock
          </h2>
          <p className="text-sm text-muted-strong">Speak or type. Nothing changes until you confirm.</p>
        </div>
        <button type="button" onClick={onClose} className="btn btn-quiet -mr-2 min-h-11 px-3" aria-label="Close">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="mt-4 flex items-center gap-4 rounded-[1.25rem] bg-forest p-4 text-white" aria-live="polite">
        <div className="relative flex size-16 shrink-0 items-center justify-center">
          {listening && <span aria-hidden className="listening-ring absolute inset-0 rounded-full bg-white/40" />}
          <button
            type="button"
            onClick={() => void toggle()}
            disabled={unavailable || busy}
            aria-label={unavailable ? "Voice isn't available" : listening ? "Stop recording" : "Tap to speak"}
            className="relative flex size-16 items-center justify-center rounded-full bg-white text-forest shadow disabled:cursor-not-allowed disabled:bg-white/70"
            data-testid="assistant-mic"
          >
            {unavailable ? (
              <MicOff className="size-7" aria-hidden />
            ) : busy ? (
              <LoaderCircle className="size-7 animate-spin" aria-hidden />
            ) : listening ? (
              <Square className="size-6 fill-current" aria-hidden />
            ) : (
              <Mic className="size-7" aria-hidden />
            )}
          </button>
        </div>
        <div className="min-w-0">
          <p className="font-bold" data-testid="assistant-status">
            {unavailable ? "Voice isn't available here" : state.status === "ERROR" ? "Nothing was saved" : copy.title}
          </p>
          <p className="text-sm text-white/85">
            {unavailable ? "You can still type below." : state.status === "ERROR" ? (state.message ?? copy.detail) : copy.detail}
          </p>
          {(listening || state.status === "REQUESTING_PERMISSION") && (
            <button type="button" onClick={cancel} className="mt-1.5 text-sm font-semibold underline">
              Cancel
            </button>
          )}
        </div>
      </div>

      <form onSubmit={send} className="mt-4">
        <label htmlFor="assistant-text" className="text-sm font-semibold text-muted-strong">
          Or type it
        </label>
        <div className="mt-1 flex gap-2">
          <input
            ref={input}
            id="assistant-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Are we ready for tomorrow?"
            maxLength={300}
            autoComplete="off"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-base focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
            data-testid="assistant-text"
          />
          <button type="submit" className="btn btn-primary min-h-12 px-4" disabled={!text.trim() || busy} data-testid="assistant-send">
            <Send className="size-4" aria-hidden /> Send
          </button>
        </div>
      </form>

      {answer && (
        <div className="mt-4" data-testid="assistant-answer">
          <AnswerView answer={answer} />
        </div>
      )}

      <div className="mt-5">
        <p className="text-sm font-semibold text-muted-strong">Try saying</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {ASSISTANT_EXAMPLES.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => {
                  setText(ex.sentence);
                  input.current?.focus();
                }}
                className="rounded-full border border-line bg-oat px-3 py-1.5 text-left text-sm hover:border-forest"
                data-testid={`assistant-example-${ex.id}`}
              >
                <span className="font-semibold text-forest">{ex.label}:</span> {ex.sentence}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-5 border-t border-line pt-4 text-sm text-muted-strong">
        Prefer a form?{" "}
        <Link href="/entry/manual" className="font-semibold text-forest underline">
          <Keyboard className="mr-1 inline size-4" aria-hidden />
          Record stock with a form
        </Link>{" "}
        or change bookings on{" "}
        <Link href="/plan" className="font-semibold text-forest underline">
          Tomorrow&apos;s plan
        </Link>
        .
      </p>
    </div>
  );
}

/** The button that opens the assistant. */
export function TalkButton({ className = "", prefill, children, testId }: { className?: string; prefill?: string; children?: React.ReactNode; testId?: string }) {
  const { open } = useAssistant();
  return (
    <button type="button" onClick={() => open(prefill)} className={className} data-testid={testId}>
      {children ?? (
        <>
          <Mic className="size-5" aria-hidden /> Talk to BoloStock
        </>
      )}
    </button>
  );
}
