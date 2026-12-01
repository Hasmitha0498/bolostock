import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { computeReadiness } from "@/lib/analytics/readiness";
import { listRequirements, listTomorrowBookings } from "@/lib/analytics/plan";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { formatClock, formatDateKey, formatQty, unitLabel } from "@/lib/format";
import { CoverageBar, STATUS_LABEL } from "@/components/dashboard/readiness-card";
import { WhatIf } from "@/components/plan/what-if";
import { PlanEditor } from "@/components/plan/plan-editor";
import { PageHeader } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tomorrow's plan" };

export default async function PlanPage() {
  const session = await getCurrentSession();
  const db = getDb();
  const r = await computeReadiness(db, session.id);
  const requirements = (await listRequirements(db, session.id)).map((x) => ({ ...x, quantity: String(Number(x.quantity)) }));
  const bookings = await listTomorrowBookings(db, session.id);
  const st = STATUS_LABEL[r.status];
  const types = [...new Set(requirements.map((x) => x.serviceType))];
  const firstType = r.services[0]?.serviceType ?? types[0] ?? "Lightening";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/demo" className="btn btn-quiet -ml-3">
        <ArrowLeft className="size-4" aria-hidden /> Back to the dashboard
      </Link>
      <PageHeader
        title="Tomorrow's plan"
        description={`${formatDateKey(r.date)}. What tomorrow's booked services need, and what your recorded stock can cover.`}
        action={
          <span className={`chip px-3 py-1 text-sm ${st.cls}`} data-testid="plan-status">
            {st.label}
          </span>
        }
      />

      <section className="card p-5 sm:p-6" aria-labelledby="booked-title">
        <h2 id="booked-title" className="text-lg font-bold">
          Booked for tomorrow
        </h2>
        {r.services.length ? (
          <ul className="mt-2 space-y-1">
            {r.services.map((x) => (
              <li key={x.serviceType} className="flex justify-between gap-3">
                <span>
                  {x.appointments} {x.serviceType.toLowerCase()} {x.appointments === 1 ? "appointment" : "appointments"}
                </span>
                <span className="text-right text-sm text-muted-strong">
                  {bookings
                    .filter((b) => b.serviceType === x.serviceType)
                    .map((b, i) => (
                      <span key={b.reference} data-testid={`booking-${b.reference}`}>
                        {i > 0 && ", "}
                        Service {b.reference}
                        {b.scheduledAt && ` at ${formatClock(b.scheduledAt)}`}
                      </span>
                    ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted-strong">No services are booked for tomorrow yet.</p>
        )}
        <p className={`mt-4 rounded-2xl p-4 ${r.status === "AT_RISK" ? "bg-amber" : r.status === "COVERED" ? "bg-sage" : "bg-oat"}`} data-testid="plan-summary">
          <strong>{r.headline}.</strong> {r.summary}
        </p>
      </section>

      {r.lines.length > 0 && (
        <section className="card p-5 sm:p-6" aria-labelledby="materials-title">
          <h2 id="materials-title" className="text-lg font-bold">
            Materials needed
          </h2>
          <ul className="mt-4 space-y-5">
            {r.lines.map((l) => {
              const short = Number(l.shortage) > 0;
              return (
                <li key={l.productCode} data-testid={`plan-line-${l.productCode}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/stock/${l.productCode}`} className="font-bold hover:underline">
                      {l.productName}
                    </Link>
                    <span className={`font-bold ${short ? "text-amber-ink" : "text-forest"}`}>
                      {short ? `About ${formatQty(l.shortage, l.baseUnit)} short` : `${formatQty(l.surplus, l.baseUnit)} to spare`}
                    </span>
                  </div>
                  <p className="mb-1.5 text-sm text-muted-strong">
                    {formatQty(l.required, l.baseUnit)} needed · {formatQty(l.available, l.baseUnit)} recorded
                    {l.leadDays !== null ? ` · supplier takes ${l.leadDays} ${l.leadDays === 1 ? "day" : "days"}` : ""}
                  </p>
                  <CoverageBar required={l.required} available={l.available} unit={l.baseUnit} label={l.productName} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {r.actions.length > 0 && (
        <section className="rounded-[1.25rem] border border-amber-line bg-amber p-5 sm:p-6" aria-labelledby="actions-title">
          <h2 id="actions-title" className="text-lg font-bold text-amber-ink">
            What to do
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5" data-testid="plan-actions">
            {r.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
          <p className="mt-3 text-sm">BoloStock doesn&apos;t cancel, move or order anything. These are checks for you and your team.</p>
        </section>
      )}

      <details className="card px-5 py-4">
        <summary className="font-semibold text-forest">Here&apos;s how we worked that out</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.95rem]">
          {r.calculation.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>

      <WhatIf serviceTypes={types} defaultType={firstType} />

      <PlanEditor
        services={r.services.map((x) => ({ serviceType: x.serviceType, appointments: x.appointments }))}
        requirements={requirements.map((x) => ({ ...x, unitText: unitLabel(x.baseUnit) }))}
      />
    </div>
  );
}
