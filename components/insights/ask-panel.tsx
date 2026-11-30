"use client";

import { useCallback, useState } from "react";
import type { Answer, QuestionInput } from "@/lib/analytics/questions";
import { api } from "@/lib/client/api";
import { AnswerView } from "./answer-view";

type Kind = QuestionInput["kind"];
type Period = NonNullable<QuestionInput["period"]>;

const QUESTIONS: Array<{ kind: Kind; label: string; period?: Period; productId?: string; serviceType?: string; count?: number }> = [
  { kind: "TOMORROW_READINESS", label: "Are we ready for tomorrow?" },
  { kind: "SERVICE_CAPACITY", label: "Can we take one more lightening appointment?", serviceType: "Lightening", count: 1 },
  { kind: "MATERIAL_SHORTAGE", label: "What are we short of?" },
  { kind: "RECOMMENDED_ACTION", label: "What should I do?" },
  { kind: "LOW_STOCK", label: "What should I order?" },
  { kind: "CURRENT_STOCK", label: "How much Mocha 5.3 is left?", productId: "p_mocha53" },
  { kind: "USAGE_COST", label: "Which products cost the most this week?", period: "THIS_WEEK" },
  { kind: "WASTE_SUMMARY", label: "What was wasted recently?", period: "LAST_30_DAYS" },
  { kind: "RECENT_ACTIVITY", label: "What happened with my stock today?", period: "TODAY" },
];

const PERIODS: Array<{ id: Period; label: string }> = [
  { id: "TODAY", label: "Today" },
  { id: "THIS_WEEK", label: "Last 7 days" },
  { id: "LAST_30_DAYS", label: "Last 30 days" },
];

export function AskPanel({
  products,
  initialQuestion,
  initialAnswer,
  voiceLive,
}: {
  products: Array<{ code: string; name: string }>;
  initialQuestion: { kind: Kind; productId: string | null; period: Period | null } | null;
  initialAnswer: Answer | null;
  voiceLive: boolean;
}) {
  const [current, setCurrent] = useState<{ kind: Kind; productId: string | null; period: Period | null; serviceType?: string | null; count?: number | null } | null>(initialQuestion);
  const [answer, setAnswer] = useState<Answer | null>(initialAnswer);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ask = useCallback(async (q: { kind: Kind; productId: string | null; period: Period | null; serviceType?: string | null; count?: number | null }) => {
    setCurrent(q);
    setBusy(true);
    setError(null);
    const res = await api<Answer>("/api/questions/answer", { body: q });
    setBusy(false);
    if (res.ok) setAnswer(res.data);
    else {
      setAnswer(null);
      setError(res.error.message);
    }
  }, []);

  return (
    <div className="space-y-5">
      <section aria-labelledby="questions-title">
        <h2 id="questions-title" className="label-caps text-muted-strong">
          Things you can ask
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {QUESTIONS.map((q) => (
            <li key={q.label}>
              <button
                type="button"
                className={`flex min-h-14 w-full items-center rounded-2xl border px-4 py-3 text-left font-semibold ${current?.kind === q.kind ? "border-forest bg-sage text-forest" : "border-line bg-surface hover:border-forest"}`}
                onClick={() => void ask({ kind: q.kind, productId: q.productId ?? null, period: q.period ?? null, serviceType: q.serviceType ?? null, count: q.count ?? null })}
              >
                &ldquo;{q.label}&rdquo;
              </button>
            </li>
          ))}
        </ul>
        {voiceLive && <p className="mt-3 text-sm text-muted-strong">You can also ask out loud from the Make an entry screen.</p>}
      </section>

      {current && (current.kind === "CURRENT_STOCK" || current.kind === "USAGE_COST" || current.kind === "WASTE_SUMMARY" || current.kind === "RECENT_ACTIVITY") && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          {current.kind === "CURRENT_STOCK" ? (
            <label className="flex-1">
              <span className="font-semibold">Product</span>
              <select className="field mt-1" value={current.productId ?? ""} onChange={(e) => void ask({ ...current, productId: e.target.value || null })}>
                <option value="">Choose a product</option>
                {products.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={(current.period ?? (current.kind === "USAGE_COST" ? "THIS_WEEK" : current.kind === "RECENT_ACTIVITY" ? "TODAY" : "LAST_30_DAYS")) === p.id}
                  className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold aria-pressed:border-forest aria-pressed:bg-forest aria-pressed:text-white"
                  onClick={() => void ask({ ...current, period: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {busy && (
        <p role="status" className="text-muted-strong">
          Looking at your records...
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          {error}
        </p>
      )}
      {answer && !busy && <AnswerView answer={answer} />}
    </div>
  );
}
