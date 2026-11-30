import Link from "next/link";
import { ArrowRight, CircleCheck, ShoppingBag } from "lucide-react";
import type { CommitResult } from "@/lib/ledger/types";
import { formatQty, formatRupees } from "@/lib/format";
import { CountTo } from "./count-to";

/** Shown only after the server confirms the database transaction committed. */
export function SuccessView({ result }: { result: CommitResult }) {
  const count = result.changes.length;
  return (
    <div className="space-y-5" data-testid="success-view">
      <header className="flex items-start gap-3">
        <CircleCheck className="mt-1 size-8 shrink-0 text-forest" aria-hidden />
        <div>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.1rem]" tabIndex={-1} id="saved-title">
            Saved. Your stock is updated.
          </h1>
          <p className="mt-1 text-lg text-muted-strong">
            {count} {count === 1 ? "product" : "products"} updated.
            {result.replayed && " This entry had already been saved, so nothing was added twice."}
          </p>
        </div>
      </header>

      <ul className="grid gap-4 sm:grid-cols-2">
        {result.changes.map((c) => (
          <li key={c.code} className="card p-5" data-testid={`impact-${c.code}`}>
            <p className="label-caps text-muted-strong">{c.name}</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-sm text-muted-strong">Before</p>
                <p className="whitespace-nowrap text-2xl font-bold text-muted-strong">{formatQty(c.before, c.baseUnit)}</p>
              </div>
              <ArrowRight className="mb-2 size-6 shrink-0 text-muted" aria-hidden />
              <div className="text-right">
                <p className="text-sm text-muted-strong">Now</p>
                <p className="whitespace-nowrap text-[2rem] font-extrabold leading-none text-forest">
                  <CountTo from={c.before} to={c.after} unit={c.baseUnit} testId={`after-${c.code}`} />
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {result.service ? (
        <div className="flex items-center justify-between gap-3 rounded-[1.25rem] bg-sage p-5">
          <span className="font-semibold text-charcoal">Products used for service {result.service.reference}</span>
          <span className="text-2xl font-extrabold text-forest" data-testid="service-cost">
            {formatRupees(result.service.costAfter)}
          </span>
        </div>
      ) : result.transactionCost ? (
        <div className="flex items-center justify-between gap-3 rounded-[1.25rem] bg-sage p-5">
          <span className="font-semibold text-charcoal">{result.intent === "RECEIVE" ? "Value of stock received" : result.intent === "WASTE" ? "Value of product wasted" : "Product cost of this entry"}</span>
          <span className="text-2xl font-extrabold text-forest">{formatRupees(result.transactionCost)}</span>
        </div>
      ) : null}

      {result.newAlerts.map((a) => (
        <div key={a.code} role="status" className="rounded-[1.25rem] border border-amber-line bg-amber p-5" data-testid={`new-alert-${a.code}`}>
          <p className="label-caps flex items-center gap-2 text-amber-ink">
            <ShoppingBag className="size-4" aria-hidden /> New: Time to order
          </p>
          <p className="mt-1.5 text-charcoal">{a.message}</p>
          <Link href={`/stock/${a.code}#order`} className="btn btn-quiet -ml-3 mt-1">
            See how much to order
          </Link>
        </div>
      ))}
      {result.resolvedAlerts.map((a) => (
        <div key={a.code} role="status" className="rounded-[1.25rem] border border-sage-strong bg-sage p-5" data-testid={`resolved-alert-${a.code}`}>
          <p className="label-caps text-forest">Order warning cleared</p>
          <p className="mt-1.5 text-charcoal">{a.message}</p>
        </div>
      ))}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/demo" className="btn btn-primary">
          See updated dashboard
        </Link>
        <Link href={`/activity/${result.transactionId}`} className="btn btn-secondary">
          View entry
        </Link>
        <Link href="/entry" className="btn btn-secondary">
          Record another
        </Link>
      </div>
    </div>
  );
}
