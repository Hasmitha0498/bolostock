import Link from "next/link";
import { ArrowRight, Archive, CalendarClock, ClipboardList, PackageMinus, Scale, ShoppingBag } from "lucide-react";
import type { InsightCard as Card, InsightKind } from "@/lib/analytics/insights";
import { toneInk, toneSurface, type Tone } from "@/components/shared/ui";

const KIND: Record<InsightKind, { tone: Tone; icon: typeof ShoppingBag }> = {
  READINESS: { tone: "amber", icon: CalendarClock },
  ORDER_SOON: { tone: "amber", icon: ShoppingBag },
  MISSING_ENTRY: { tone: "plain", icon: ClipboardList },
  WASTE: { tone: "coral", icon: PackageMinus },
  EXCESS: { tone: "sage", icon: Archive },
  MISMATCH: { tone: "plain", icon: Scale },
};

/** One action card: what happened, why it matters, what to do, and how it was worked out. */
export function InsightCardView({ card, compact = false }: { card: Card; compact?: boolean }) {
  const { tone, icon: Icon } = KIND[card.kind];
  return (
    <article className={`rounded-[1.25rem] border p-5 sm:p-6 ${toneSurface[tone]}`} aria-labelledby={`${card.id}-title`}>
      <div className="flex items-start justify-between gap-3">
        <p className={`label-caps flex items-center gap-2 ${toneInk[tone]}`}>
          <Icon className="size-4" aria-hidden />
          {card.label}
        </p>
      </div>
      <h3 id={`${card.id}-title`} className="mt-2 text-xl font-extrabold text-charcoal">
        {card.productName}
      </h3>
      <p className="mt-1 text-2xl font-extrabold tracking-tight text-charcoal">{card.headline}</p>

      <div className="mt-3 space-y-1.5 text-[0.98rem] text-charcoal">
        <p>{card.what}</p>
        <p>{card.why}</p>
        {!compact && <p className="font-semibold">{card.todo}</p>}
      </div>

      {!compact && (
        <>
          <details className="mt-4 rounded-2xl bg-white/60 px-4 py-3">
            <summary className="font-semibold text-forest">Here&apos;s how we worked that out</summary>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {card.figures.map((f) => (
                <div key={f.label} className="min-w-0">
                  <dt className="text-sm text-muted-strong">{f.label}</dt>
                  <dd className="mt-0.5 break-words font-bold">{f.value}</dd>
                </div>
              ))}
            </dl>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[0.95rem] text-charcoal">
              {card.calculation.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={card.action.href} className="btn btn-secondary">
          {card.action.label} <ArrowRight className="size-4" aria-hidden />
        </Link>
        {!compact &&
          card.links.map((l) => (
            <Link key={l.href + l.label} href={l.href} className="btn-quiet btn">
              {l.label}
            </Link>
          ))}
      </div>
    </article>
  );
}
