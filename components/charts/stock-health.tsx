import Link from "next/link";
import type { Dashboard } from "@/lib/analytics/views";
import { formatQty } from "@/lib/format";

/**
 * Stock health bars. Scale: the marker in the middle of each bar is the
 * product's reorder point. A bar past the marker has more than enough; a full
 * bar is twice the reorder point or more.
 */
export function StockHealth({ items }: { items: Dashboard["stockHealth"] }) {
  return (
    <figure>
      <ul className="space-y-4">
        {items.map((i) => {
          const low = i.status === "ORDER_SOON";
          return (
            <li key={i.code}>
              <Link href={`/stock/${i.code}`} className="block rounded-xl p-1 hover:bg-oat">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{i.name}</span>
                  <span className={`text-right font-bold ${low ? "text-amber-ink" : "text-charcoal"}`}>{formatQty(i.balance, i.baseUnit)}</span>
                </div>
                <div
                  className="relative mt-1.5 h-2.5 rounded-full bg-sage"
                  role="img"
                  aria-label={`${i.name}: ${formatQty(i.balance, i.baseUnit)}. Reorder point ${formatQty(i.reorderPoint, i.baseUnit)}. ${i.statusLabel}.`}
                >
                  <div
                    className={`h-full rounded-full ${low ? "bg-[#b7791f]" : "bg-forest"}`}
                    style={{ width: `${Math.max(3, Math.round(i.ratio * 100))}%` }}
                  />
                  <span aria-hidden className="absolute left-1/2 top-[-3px] h-[16px] w-[2px] rounded bg-charcoal/60" />
                </div>
                {low && <span className="mt-1 block text-sm font-semibold text-amber-ink">{i.statusLabel}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-4 text-sm text-muted-strong">
        The small line marks each product&apos;s reorder point. Bars that stop before the line need ordering soon.
      </figcaption>
    </figure>
  );
}
