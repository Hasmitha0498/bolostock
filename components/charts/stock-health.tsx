import Link from "next/link";
import type { Dashboard } from "@/lib/analytics/views";
import { formatQty } from "@/lib/format";

/**
 * Stock level bars. Scale: half a bar is the product's order level, a full bar is
 * twice the order level or more. Amber bars are below the order level.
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
                  aria-label={`${i.name}: ${formatQty(i.balance, i.baseUnit)}. Order level ${formatQty(i.reorderPoint, i.baseUnit)}. ${i.statusLabel}.`}
                >
                  <div
                    className={`h-full rounded-full ${low ? "bg-[#b7791f]" : "bg-forest"}`}
                    style={{ width: `${Math.max(3, Math.round(i.ratio * 100))}%` }}
                  />
                </div>
                {low && <span className="mt-1 block text-sm font-semibold text-amber-ink">{i.statusLabel}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-4 text-sm text-muted-strong">
        Amber means it&apos;s time to order. Fuller bars mean more stock compared with what you use.
      </figcaption>
    </figure>
  );
}
