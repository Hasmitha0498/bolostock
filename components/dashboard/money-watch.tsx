import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Dashboard } from "@/lib/analytics/views";
import { formatRupees } from "@/lib/format";

function list(names: string[]) {
  return names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The money view of Things to do. Rupee amounts come only from recorded values:
 * the cost of logged waste and the value of slow-moving stock on the shelf.
 * Running out and missing entries are counted, never priced, because their cost isn't recorded.
 */
export function MoneyWatch({ data }: { data: Dashboard["moneyWatch"] }) {
  const wasted = Number(data.wasted);
  const idle = Number(data.idle);
  const total = wasted + idle;
  const rows = [
    wasted > 0 && { tone: "bg-coral-ink", text: `${formatRupees(data.wasted)} of product wasted this week` },
    idle > 0 && { tone: "bg-forest-soft", text: `${formatRupees(data.idle)} recorded in stock but slow to use (${list(data.idleProducts)})` },
    data.runningOut.length > 0 && {
      tone: "bg-[#b7791f]",
      text: `${list(data.runningOut)} ${data.runningOut.length === 1 ? "is" : "are"} about to run out, which can cost you services`,
    },
    data.unrecorded.length > 0 && {
      tone: "bg-muted",
      text: `${list(data.unrecorded)} ${data.unrecorded.length === 1 ? "has" : "have"} no products recorded`,
    },
  ].filter(Boolean) as Array<{ tone: string; text: string }>;
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="money-title" className="card p-5 sm:p-6" data-testid="money-watch">
      <p className="label-caps text-muted-strong">Where money needs a look</p>
      <h2 id="money-title" className="mt-1 text-2xl font-extrabold tracking-tight">
        {total > 0 ? `${formatRupees(total)} of product needs a look` : "A few things need a look"}
      </h2>
      {total > 0 && (
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-sage" role="img" aria-label={`${formatRupees(data.wasted)} wasted, ${formatRupees(data.idle)} recorded in stock but slow to use`}>
          <div className="bg-coral-ink" style={{ width: `${(wasted / total) * 100}%`, minWidth: wasted > 0 ? 6 : 0 }} />
          <div className="bg-forest-soft" style={{ width: `${(idle / total) * 100}%` }} />
        </div>
      )}
      <ul className="mt-4 space-y-2.5">
        {rows.map((r) => (
          <li key={r.text} className="flex items-start gap-3 text-[0.98rem]">
            <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full ${r.tone}`} />
            <span>{r.text}</span>
          </li>
        ))}
      </ul>
      <Link href="/todo" className="btn btn-secondary mt-4">
        See what to do <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
