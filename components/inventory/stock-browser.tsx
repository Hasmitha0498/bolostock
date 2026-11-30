"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import type { StockItem } from "@/lib/analytics/views";
import { formatQty, unitLabel } from "@/lib/format";
import { StatusPill } from "@/components/shared/ui";

const FILTERS = [
  { id: "ALL", label: "All" },
  { id: "ORDER_SOON", label: "Order soon" },
  { id: "ENOUGH", label: "Enough stock" },
] as const;

export function StockBrowser({ items }: { items: StockItem[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("ALL");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter === "ALL" || (filter === "ORDER_SOON" ? i.status === "ORDER_SOON" : i.status !== "ORDER_SOON")) &&
        (!q || `${i.name} ${i.category} ${i.variant ?? ""}`.toLowerCase().includes(q)),
    );
  }, [items, query, filter]);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
          <span className="sr-only">Search products</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field pl-10" placeholder="Search products" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div role="group" aria-label="Filter" className="flex gap-2 overflow-x-auto">
          {FILTERS.map((f) => {
            const count = f.id === "ALL" ? items.length : items.filter((i) => (f.id === "ORDER_SOON" ? i.status === "ORDER_SOON" : i.status !== "ORDER_SOON")).length;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`min-h-11 shrink-0 rounded-full border px-4 font-semibold ${filter === f.id ? "border-forest bg-forest text-white" : "border-line bg-surface text-charcoal"}`}
              >
                {f.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <ul className="mt-5 grid gap-3 md:grid-cols-2">
        {shown.map((i) => (
          <li key={i.code}>
            <Link href={`/stock/${i.code}`} className="card group flex items-center gap-4 p-4 hover:border-forest" data-testid={`stock-${i.code}`}>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{i.name}</p>
                <p className="text-sm text-muted-strong">
                  {i.category}
                  {i.packUnit !== i.baseUnit ? ` · 1 ${unitLabel(i.packUnit, 1)} = ${formatQty(i.packQuantity, i.baseUnit)}` : ""}
                </p>
                <div className="mt-2">
                  <StatusPill status={i.status} label={i.statusLabel} />
                </div>
              </div>
              <div className="text-right">
                <p className="text-2xl font-extrabold" data-testid={`balance-${i.code}`}>{formatQty(i.balance, i.baseUnit)}</p>
                <p className="text-xs text-muted-strong">on record</p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mt-6 text-muted-strong">No products match. Try a different search or filter.</p>}
    </div>
  );
}
