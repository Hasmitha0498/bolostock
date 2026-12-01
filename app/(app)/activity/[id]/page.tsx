import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getTransactionDetail } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { formatDateTime, formatQty, formatRupees, unitLabel } from "@/lib/format";
import { CorrectLine } from "@/components/inventory/correct-line";
import { Figure, Notice } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Entry details" };

export default async function TransactionPage(props: PageProps<"/activity/[id]">) {
  const { id } = await props.params;
  const session = await getCurrentSession();
  const d = await getTransactionDetail(getDb(), session.id, id);
  if (!d) notFound();
  const t = d.item;
  // Corrections and undos show signed movements rather than an entered amount.
  const isCorrection = t.type === "CORRECT" || t.type === "REVERSE";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/activity" className="btn btn-quiet -ml-3">
        <ArrowLeft className="size-4" aria-hidden /> Activity
      </Link>
      <header>
        <p className="label-caps text-muted-strong">{t.verb}</p>
        <h1 className="mt-1 text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.1rem]">{t.title}</h1>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure label="When" value={formatDateTime(t.at)} />
          <Figure label="Person" value={t.actorName ?? "Not recorded"} />
          <Figure label="Service" value={t.serviceReference ? `Service ${t.serviceReference}` : "None"} />
          <Figure label="Recorded by" value={`${t.sourceLabel}${t.editedOnReview ? ", edited on review" : ""}`} />
        </dl>
        <p className="mt-3">
          <span className="chip bg-sage text-forest">Confirmed and saved</span>
          {t.isSample && <span className="chip ml-2 bg-oat text-muted-strong">Sample history</span>}
        </p>
      </header>

      {t.transcript && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-muted-strong">{t.source === "SIMULATOR" ? "Development simulator command" : "What was said"}</p>
          <p className="mt-1">&ldquo;{t.transcript}&rdquo;</p>
        </div>
      )}

      {isCorrection && d.original && (
        <Notice tone="amber" title="This is a correction">
          It changes an earlier entry: <Link className="font-bold underline" href={`/activity/${d.original.id}`}>{d.original.title}</Link> ({formatDateTime(d.original.at)}). The earlier entry is kept unchanged in the history.
        </Notice>
      )}

      {t.type === "REVERSE" && d.undoLink && (
        <Notice tone="amber" title="This is an undo">
          It reverses an earlier entry: <Link className="font-bold underline" href={`/activity/${d.undoLink.id}`} data-testid="link-undone-entry">{d.undoLink.title}</Link> ({formatDateTime(d.undoLink.at)}). The earlier entry is kept in the history, marked as undone.
        </Notice>
      )}
      {t.reversedById && d.undoLink && (
        <Notice tone="amber" title="Undone">
          This entry was undone <Link className="font-bold underline" href={`/activity/${d.undoLink.id}`} data-testid="link-undo-entry">{formatDateTime(d.undoLink.at)}</Link>. It no longer counts in stock, costs or usage.
        </Notice>
      )}

      <section aria-label="Products" className="card divide-y divide-line">
        {d.effectiveLines.map((l) => {
          const corrected = l.history.length > 0;
          return (
            <div key={l.lineId} className="p-5" data-testid={`line-${l.productCode}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/stock/${l.productCode}`} className="text-lg font-bold hover:underline">
                    {l.productName}
                  </Link>
                  {l.enteredUnit !== l.baseUnit && !isCorrection && (
                    <p className="text-sm text-muted-strong">
                      Entered as {formatQty(l.enteredQuantity, l.enteredUnit)} = {formatQty(l.baseQuantity, l.baseUnit)}
                    </p>
                  )}
                  {l.wasteReason && <p className="text-sm text-muted-strong">Reason: {l.wasteReason}</p>}
                </div>
                <div className="text-right">
                  {isCorrection ? (
                    <p className="text-2xl font-extrabold">
                      {l.direction === 1 ? "+" : "-"}
                      {formatQty(l.baseQuantity, l.baseUnit)}
                      <span className="block text-sm font-semibold text-muted-strong">{l.direction === 1 ? "returned to stock" : "taken from stock"}</span>
                    </p>
                  ) : corrected ? (
                    <>
                      <p className="text-base font-semibold text-muted-strong line-through">{formatQty(l.baseQuantity, l.baseUnit)}</p>
                      <p className="text-2xl font-extrabold text-forest" data-testid={`current-${l.productCode}`}>
                        {formatQty(l.currentQuantity, l.baseUnit)}
                      </p>
                    </>
                  ) : (
                    <p className="text-2xl font-extrabold" data-testid={`current-${l.productCode}`}>
                      {formatQty(l.baseQuantity, l.baseUnit)}
                    </p>
                  )}
                </div>
              </div>
              {l.unitCost && !isCorrection && (
                <p className="mt-1 text-sm text-muted-strong">
                  {formatRupees(l.currentCost ?? "0")} at {formatRupees(l.unitCost)} per {unitLabel(l.baseUnit, 1)} (cost saved with this entry)
                </p>
              )}
              {corrected && (
                <ol className="mt-3 space-y-1 rounded-xl bg-amber p-3 text-[0.95rem] text-charcoal">
                  {l.history.map((h) => (
                    <li key={h.correctionId}>
                      <Link href={`/activity/${h.correctionId}`} className="underline">
                        Corrected {formatDateTime(h.at)}
                      </Link>
                      : {formatQty(h.previous, l.baseUnit)} → {formatQty(h.next, l.baseUnit)} ({Number(h.difference) > 0 ? "+" : ""}
                      {formatQty(h.difference, l.baseUnit)})
                    </li>
                  ))}
                </ol>
              )}
              {l.canCorrect && (
                <CorrectLine transactionId={t.id} productCode={l.productCode} productName={l.productName} current={l.currentQuantity} baseUnit={l.baseUnit} />
              )}
            </div>
          );
        })}
        {d.totalCost && !isCorrection && (
          <div className="flex items-center justify-between gap-3 p-5">
            <span className="font-semibold">{t.type === "RECEIVE" ? "Value received" : t.type === "WASTE" ? "Value wasted" : t.type === "OPENING" ? "Value of opening stock" : "Product cost"}</span>
            <span className="text-2xl font-extrabold text-forest" data-testid="entry-cost">
              {formatRupees(d.totalCost)}
            </span>
          </div>
        )}
        {d.serviceCost && (
          <div className="flex items-center justify-between gap-3 p-5">
            <span className="font-semibold">All products used for service {t.serviceReference}</span>
            <span className="text-xl font-extrabold" data-testid="service-total">
              {formatRupees(d.serviceCost)}
            </span>
          </div>
        )}
      </section>
      {d.corrections.length > 0 && (
        <p className="text-sm text-muted-strong">
          {d.corrections.length} {d.corrections.length === 1 ? "correction has" : "corrections have"} been saved for this entry. Amounts above show the corrected values.
        </p>
      )}
    </div>
  );
}
