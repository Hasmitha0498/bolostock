"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical } from "lucide-react";
import type { VoiceFixture } from "@/fixtures/voice/commands";
import type { Answer, UnsupportedAnswer } from "@/lib/analytics/questions";
import { api } from "@/lib/client/api";
import { AnswerView } from "@/components/insights/answer-view";

type Result =
  | { kind: "DRAFT"; draft: { draftId: string } }
  | { kind: "ANSWER"; answer: Answer }
  | { kind: "UNSUPPORTED"; answer: UnsupportedAnswer; message: string };

/**
 * DEVELOPMENT ONLY. Sends a structured command fixture (the same contract the
 * voice package returns) through the real server validation. It is not speech
 * recognition and is labelled so it can't be mistaken for it.
 */
export function DevSimulator({ fixtures }: { fixtures: VoiceFixture[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | UnsupportedAnswer | null>(null);
  const [custom, setCustom] = useState("");

  async function send(id: string, interpretation: unknown) {
    setBusy(id);
    setError(null);
    setAnswer(null);
    const result = await api<Result>("/api/voice/interpret", { body: { simulator: true, interpretation } });
    setBusy(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    if (result.data.kind === "DRAFT") router.push(`/entry/review/${result.data.draft.draftId}`);
    else setAnswer(result.data.answer);
  }

  function sendCustom() {
    try {
      void send("custom", JSON.parse(custom));
    } catch {
      setError("That is not valid JSON.");
    }
  }

  const groups: Array<[string, VoiceFixture[]]> = [
    ["Golden commands", fixtures.filter((f) => f.group === "golden")],
    ["Edge cases", fixtures.filter((f) => f.group === "edge")],
  ];

  return (
    <section aria-labelledby="sim-title" className="rounded-[1.25rem] border-2 border-dashed border-[#b9a27a] bg-[#fffaf0] p-5">
      <h2 id="sim-title" className="flex items-center gap-2 font-extrabold text-amber-ink">
        <FlaskConical className="size-5" aria-hidden /> Development simulator
      </h2>
      <p className="mt-1 text-sm text-charcoal">
        Not live speech. Each button sends a fixed, structured command in the voice contract format through the real checks and ledger.
        You still review and confirm before anything is saved.
      </p>
      {groups.map(([title, list]) => (
        <div key={title} className="mt-4">
          <h3 className="label-caps text-muted-strong">{title}</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {list.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void send(f.id, { ...f.interpretation, requestId: `sim-${f.id}-${Date.now()}` })}
                  className="w-full rounded-xl border border-line bg-surface p-3 text-left hover:border-forest disabled:opacity-60"
                  data-testid={`sim-${f.id}`}
                >
                  <span className="block text-sm font-bold text-forest">{busy === f.id ? "Checking..." : f.label}</span>
                  <span className="mt-0.5 block text-sm text-charcoal">&ldquo;{f.interpretation.transcript}&rdquo;</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <details className="mt-4">
        <summary className="text-sm font-semibold text-forest">Send custom contract JSON</summary>
        <label className="mt-2 block text-sm">
          <span className="sr-only">VoiceInterpretationV1 JSON</span>
          <textarea className="field min-h-40 font-mono text-xs" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder='{"schemaVersion":"1.0", ...}' />
        </label>
        <button type="button" className="btn btn-secondary mt-2" onClick={sendCustom} disabled={busy !== null || !custom.trim()}>
          Send to review
        </button>
      </details>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral p-3 text-sm font-semibold text-coral-ink">
          {error}
        </p>
      )}
      {answer && (
        <div className="mt-4">
          <AnswerView answer={answer} />
        </div>
      )}
    </section>
  );
}
