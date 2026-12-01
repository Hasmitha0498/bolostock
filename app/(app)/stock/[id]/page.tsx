import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { getProductDetail } from "@/lib/analytics/views";
import { orderNote } from "@/lib/analytics/replenishment";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { loadCatalog } from "@/lib/ledger/catalog";
import { formatDateTime, formatQty, formatRupees, formatUnitCost, unitLabel } from "@/lib/format";
import { UsageBarChart } from "@/components/charts/usage-bar-chart";
import { ActivityRow } from "@/components/inventory/activity-row";
import { InsightCardView } from "@/components/insights/insight-card";
import { Figure, Notice, SectionTitle, StatusPill } from "@/components/shared/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/stock/[id]">) {
  const { id } = await props.params;
  const session = await getCurrentSession();
  const p = (await loadCatalog(getDb(), session.id)).find((x) => x.code === id);
  return { title: p ? p.name : "Product" };
}

export default async function ProductPage(props: PageProps<"/stock/[id]">) {
  const { id } = await props.params;
  const session = await getCurrentSession();
  const d = await getProductDetail(getDb(), session.id, id);
  if (!d) notFound();
  const p = d.product;
  const r = d.replenishment;
  const receipts = d.history.filter((h) => h.type === "RECEIVE");
  const corrections = d.history.filter((h) => h.type === "CORRECT");
  const usage = d.history.filter((h) => h.type === "CONSUME");

  return (
    <div className="space-y-6">
      <Link href="/stock" className="btn btn-quiet -ml-3">
        <ArrowLeft className="size-4" aria-hidden /> My stock
      </Link>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label-caps text-muted-strong">{p.category}</p>
          <h1 className="mt-1 text-[1.9rem] font-extrabold leading-tight tracking-tight">{p.name}</h1>
          {p.variant && <p className="text-lg text-muted-strong">{p.variant}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-sm text-muted-strong">Stock on record</p>
          <p className="text-[2.5rem] font-extrabold leading-none text-forest" data-testid="product-balance">
            {formatQty(d.balance, p.baseUnit)}
          </p>
          <div className="mt-2">
            <StatusPill status={d.status} label={d.statusLabel} />
          </div>
        </div>
      </header>

      <Notice>This amount is based on your recorded entries. A physical count can confirm what is actually there.</Notice>

      {d.cards.map((c) => (
        <InsightCardView key={c.id} card={c} />
      ))}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6" aria-labelledby="usage-title">
          <SectionTitle id="usage-title">Recorded use, last 7 days</SectionTitle>
          {r.usage7 !== "0" ? (
            <UsageBarChart data={d.usageChart} unit={p.baseUnit} summary={d.usageSentence} />
          ) : (
            <p className="text-muted-strong">{d.usageSentence} We don&apos;t have enough information yet to show a chart.</p>
          )}
          {d.todayUsage !== "0" && <p className="mt-2 text-sm text-muted-strong">Used so far today: {formatQty(d.todayUsage, p.baseUnit)}.</p>}
          <p className="mt-2 text-sm text-muted-strong">Used in the last 30 days: {formatQty(d.usage30, p.baseUnit)}.</p>
        </section>

        <section className="card p-5 sm:p-6" aria-labelledby="details-title">
          <SectionTitle id="details-title">Product details</SectionTitle>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Figure label="Pack size" value={p.packUnit === p.baseUnit ? `Counted in ${unitLabel(p.baseUnit)}` : `1 ${unitLabel(p.packUnit, 1)} = ${formatQty(p.packQuantity, p.baseUnit)}`} />
            <Figure label="Unit cost" value={formatUnitCost(p.unitCost, p.baseUnit)} />
            <Figure label="Supplier" value={p.supplierName ?? "Not set"} />
            <Figure label="Supplier takes" value={p.leadDays !== null ? `${p.leadDays} days` : "Not known"} />
            <Figure label={r.rule === "USAGE" ? "Order level" : "Minimum stock"} value={formatQty(r.reorderPoint, p.baseUnit)} />
            <Figure label="Buffer" value={formatQty(p.safetyStock, p.baseUnit)} />
          </dl>
        </section>
      </div>

      <section id="order" className="card scroll-mt-24 p-5 sm:p-6" aria-labelledby="order-title">
        <SectionTitle id="order-title">
          <span className="flex items-center gap-2">
            <ShoppingBag className="size-5" aria-hidden /> What you may need soon
          </span>
        </SectionTitle>
        {r.rule === "USAGE" && r.avgDaily ? (
          <div className="space-y-2 text-[1.02rem]">
            <p>
              You&apos;ve used about <strong>{formatQty(r.avgDaily, p.baseUnit)} a day</strong> over the last 7 full days.
              {r.daysOfCover && <> At that pace, {formatQty(d.balance, p.baseUnit)} lasts about <strong>{Math.floor(Number(r.daysOfCover))} days</strong>.</>}
            </p>
            <p>
              Order level: {formatQty(r.avgDaily, p.baseUnit)} × {p.leadDays} days delivery + {formatQty(p.safetyStock, p.baseUnit)} buffer ={" "}
              <strong>{formatQty(r.reorderPoint, p.baseUnit)}</strong>.
            </p>
            {r.suggestion ? (
              <div className="mt-3 rounded-2xl border border-amber-line bg-amber p-4 text-charcoal">
                <p className="font-bold text-amber-ink">
                  Suggested order: {r.suggestion.packs} {unitLabel(r.suggestion.packUnit, r.suggestion.packs)} ({formatQty(r.suggestion.baseQuantity, p.baseUnit)})
                </p>
                <p className="mt-1 text-[0.95rem]">{r.suggestion.calculation}</p>
                <p className="mt-1 text-[0.95rem] font-semibold" data-testid="order-note">{orderNote(r.suggestion)}</p>
                <p className="mt-2 text-sm">This is an estimate for you to review. BoloStock does not place orders.</p>
              </div>
            ) : (
              <p className="text-forest">No order needed yet. Stock is above the order level.</p>
            )}
          </div>
        ) : (
          <p>
            We don&apos;t have enough information yet to estimate daily use (use was recorded on {r.usageDays} of the last 7 days). We compare stock with the
            minimum of {formatQty(p.minStock, p.baseUnit)} instead{r.orderSoon ? ", and stock is below it" : ", and stock is above it"}.
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-3 sm:p-4" aria-labelledby="receipts-title">
          <div className="px-2 pt-2">
            <SectionTitle id="receipts-title">Recent deliveries</SectionTitle>
          </div>
          {receipts.length ? <ul className="divide-y divide-line">{receipts.slice(0, 5).map((h) => <ActivityRow key={h.id} item={h} showDate />)}</ul> : <p className="px-2 pb-2 text-muted-strong">No deliveries recorded yet.</p>}
        </section>
        <section className="card p-3 sm:p-4" aria-labelledby="waste-title">
          <div className="px-2 pt-2">
            <SectionTitle id="waste-title">Waste history</SectionTitle>
          </div>
          {d.waste.length ? (
            <ul className="divide-y divide-line">
              {d.waste.map((w) => (
                <li key={w.transactionId}>
                  <Link href={`/activity/${w.transactionId}`} className="flex justify-between gap-3 rounded-2xl p-3 hover:bg-oat">
                    <span>
                      <span className="block font-bold">{formatQty(w.quantity, p.baseUnit)}, {w.reason ?? "no reason given"}</span>
                      <span className="text-sm text-muted-strong">{formatDateTime(w.at)}</span>
                    </span>
                    <span className="font-bold text-coral-ink">{formatRupees(w.cost)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 pb-2 text-muted-strong">No waste recorded.</p>
          )}
        </section>
        <section className="card p-3 sm:p-4" aria-labelledby="corrections-title">
          <div className="px-2 pt-2">
            <SectionTitle id="corrections-title">Corrections</SectionTitle>
          </div>
          {corrections.length ? <ul className="divide-y divide-line">{corrections.map((h) => <ActivityRow key={h.id} item={h} showDate />)}</ul> : <p className="px-2 pb-2 text-muted-strong">No corrections recorded.</p>}
        </section>
        <section className="card p-3 sm:p-4" aria-labelledby="used-title">
          <div className="px-2 pt-2">
            <SectionTitle id="used-title">Recent use</SectionTitle>
          </div>
          {usage.length ? <ul className="divide-y divide-line">{usage.slice(0, 6).map((h) => <ActivityRow key={h.id} item={h} showDate />)}</ul> : <p className="px-2 pb-2 text-muted-strong">No use recorded.</p>}
        </section>
      </div>
    </div>
  );
}
