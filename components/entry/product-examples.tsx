"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { formatQty, unitLabel } from "@/lib/format";

export type EntryProduct = {
  code: string;
  shortName: string;
  name: string;
  balance: string;
  baseUnit: string;
  packUnit: string;
  packQuantity: string;
  statusLabel: string;
  status: "ORDER_SOON" | "ENOUGH" | "CHECK";
};

/** Live product quantities from this session's ledger, plus a searchable full catalogue. */
export function ProductExamples({ featured, all }: { featured: EntryProduct[]; all: EntryProduct[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const listId = useId();
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((p) => `${p.name} ${p.shortName}`.toLowerCase().includes(q)) : all;
  }, [all, query]);

  return (
    <section aria-labelledby="products-title" className="card p-5">
      <h2 id="products-title" className="label-caps text-muted-strong">
        Products you can try
      </h2>
      <ul className="mt-3 divide-y divide-line">
        {featured.map((p) => (
          <li key={p.code} className="flex items-center justify-between gap-3 py-3">
            <span className="font-semibold">{p.shortName}</span>
            <span className={`text-right text-lg font-bold ${p.status === "ORDER_SOON" ? "text-amber-ink" : ""}`} data-testid={`entry-balance-${p.code}`}>
              {formatQty(p.balance, p.baseUnit)}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-quiet mt-1 w-full justify-between px-1"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Hide all products" : "See all products"}
        <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={listId} className="mt-2">
          <label className="relative block">
            <span className="sr-only">Search products</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
            <input className="field pl-10" placeholder="Search products" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <ul className="mt-2 divide-y divide-line">
            {filtered.map((p) => (
              <li key={p.code} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted-strong">
                    {p.packUnit === p.baseUnit ? `Counted in ${unitLabel(p.baseUnit)}` : `1 ${unitLabel(p.packUnit, 1)} = ${formatQty(p.packQuantity, p.baseUnit)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right font-bold">{formatQty(p.balance, p.baseUnit)}</span>
              </li>
            ))}
            {filtered.length === 0 && <li className="py-3 text-muted-strong">No product matches &ldquo;{query}&rdquo;.</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
