import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Answer, UnsupportedAnswer } from "@/lib/analytics/questions";
import { toneInk, toneSurface } from "@/components/shared/ui";

/** A database-grounded answer: one plain sentence, then the records that support it. */
export function AnswerView({ answer, onExample }: { answer: Answer | UnsupportedAnswer; onExample?: (text: string) => void }) {
  if (!answer.supported) {
    return (
      <section aria-live="polite" className="card p-5 sm:p-6">
        <h2 className="text-xl font-extrabold">{answer.title}</h2>
        <p className="mt-2 text-charcoal">{answer.answer}</p>
        {answer.examples.length > 0 && <p className="mt-4 font-semibold">You can ask:</p>}
        <ul className="mt-2 flex flex-wrap gap-2">
          {answer.examples.map((e) => (
            <li key={e}>
              {onExample ? (
                <button type="button" className="chip min-h-10 bg-sage px-3 text-forest" onClick={() => onExample(e)}>
                  {e}
                </button>
              ) : (
                <span className="chip bg-sage text-forest">{e}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section aria-live="polite" className="card p-5 sm:p-6">
      <p className="label-caps text-forest">{answer.periodLabel ? `Answer, ${answer.periodLabel}` : "Answer"}</p>
      <h2 className="mt-1 text-2xl font-extrabold tracking-tight">{answer.title}</h2>
      <p className="mt-2 text-lg text-charcoal">{answer.answer}</p>

      {answer.evidence.length > 0 && (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {answer.evidence.map((e, i) => {
            const tone = e.tone ?? "plain";
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold ${toneInk[tone]}`}>{e.label}</span>
                  <span className="mt-0.5 block text-xl font-extrabold text-charcoal">{e.value}</span>
                  {e.detail && <span className="mt-1 block text-sm text-charcoal">{e.detail}</span>}
                </span>
                {e.href && <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />}
              </>
            );
            return (
              <li key={`${e.label}-${i}`}>
                {e.href ? (
                  <Link href={e.href} className={`flex items-center gap-3 rounded-2xl border p-4 hover:border-forest ${toneSurface[tone]}`}>
                    {body}
                  </Link>
                ) : (
                  <div className={`flex items-center gap-3 rounded-2xl border p-4 ${toneSurface[tone]}`}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {answer.explanation.length > 0 && (
        <details className="mt-4 rounded-2xl bg-oat px-4 py-3">
          <summary className="font-semibold text-forest">Here&apos;s how we worked that out</summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[0.95rem]">
            {answer.explanation.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </details>
      )}

      {answer.followUp && (
        <Link href={answer.followUp.href} className="btn btn-secondary mt-5">
          {answer.followUp.label} <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}
