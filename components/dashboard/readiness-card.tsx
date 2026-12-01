import Link from "next/link";
import { CalendarClock, CircleCheck, Mic, TriangleAlert } from "lucide-react";
import type { Readiness } from "@/lib/analytics/readiness";
import { formatDateKey, formatQty } from "@/lib/format";

export const STATUS_LABEL: Record<Readiness["status"], { label: string; cls: string }> = {
  COVERED: { label: "Looks covered", cls: "bg-sage text-forest" },
  AT_RISK: { label: "Needs attention", cls: "bg-amber text-amber-ink" },
  NEEDS_CHECKING: { label: "Needs checking", cls: "bg-coral text-coral-ink" },
  NOTHING_PLANNED: { label: "Nothing planned", cls: "bg-oat text-muted-strong" },
};

/** Needed vs recorded for one product, with the shortfall shown in amber. */
export function CoverageBar({ required, available, unit, label }: { required: string; available: string; unit: string; label: string }) {
  const req = Number(required);
  const avail = Number(available);
  const short = Math.max(0, req - avail);
  const coveredPct = req > 0 ? Math.min(100, (Math.min(avail, req) / req) * 100) : 100;
  return (
    <div
      role="img"
      aria-label={`${label}: ${formatQty(required, unit)} needed, ${formatQty(available, unit)} recorded${short > 0 ? `, ${formatQty(String(short), unit)} short` : ""}.`}
      className="flex h-3.5 overflow-hidden rounded-full bg-oat ring-1 ring-line"
    >
      <div className={short > 0 ? "bg-[#b7791f]" : "bg-forest"} style={{ width: `${coveredPct}%` }} />
      {short > 0 && (
        <div
          className="bg-amber"
          style={{ width: `${100 - coveredPct}%`, backgroundImage: "repeating-linear-gradient(135deg, transparent 0 6px, rgb(122 75 6 / 0.25) 6px 9px)" }}
        />
      )}
    </div>
  );
}

/** The Home hero: are tomorrow's booked services covered by recorded stock? */
export function ReadinessCard({ readiness }: { readiness: Readiness }) {
  const r = readiness;
  const st = STATUS_LABEL[r.status];
  // Lead with an actual shortage rather than simply the first catalogue item.
  const main = r.lines.find((line) => Number(line.shortage) > 0) ?? r.lines[0];
  const others = r.lines.filter((line) => line !== main);
  const plan = r.services.map((x) => `${x.appointments} ${x.serviceType.toLowerCase()} ${x.appointments === 1 ? "appointment" : "appointments"}`).join(" and ");
  const short = main && Number(main.shortage) > 0;
  const Icon = r.status === "COVERED" ? CircleCheck : r.status === "NOTHING_PLANNED" ? CalendarClock : TriangleAlert;

  return (
    <section
      aria-labelledby="readiness-title"
      data-testid="readiness-card"
      className={`rounded-[1.5rem] border-2 bg-surface p-5 sm:p-7 ${r.status === "AT_RISK" ? "border-amber-line" : r.status === "COVERED" ? "border-sage-strong" : "border-line"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label-caps flex items-center gap-2 text-muted-strong">
          <CalendarClock className="size-4" aria-hidden /> Tomorrow, {formatDateKey(r.date)}
        </p>
        <span className={`chip ${st.cls}`} data-testid="readiness-status">
          <Icon className="size-4" aria-hidden /> {st.label}
        </span>
      </div>
      <h2 id="readiness-title" className="mt-3 text-[1.45rem] font-extrabold leading-snug tracking-tight sm:text-2xl">
        {plan ? `${plan[0].toUpperCase()}${plan.slice(1)} booked` : "No services booked yet"}
      </h2>

      {main && (
        <>
          <p className="mt-1 text-muted-strong">{main.productName} for these services</p>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            <div>
              <dt className="text-sm text-muted-strong">Needed</dt>
              <dd className="text-2xl font-extrabold sm:text-3xl" data-testid="readiness-needed">
                {formatQty(main.required, main.baseUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-strong">Recorded</dt>
              <dd className="text-2xl font-extrabold sm:text-3xl" data-testid="readiness-available">
                {formatQty(main.available, main.baseUnit)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-strong">{short ? "Short" : "To spare"}</dt>
              <dd className={`text-2xl font-extrabold sm:text-3xl ${short ? "text-amber-ink" : "text-forest"}`} data-testid="readiness-gap">
                {formatQty(short ? main.shortage : main.surplus, main.baseUnit)}
              </dd>
            </div>
          </dl>
          <div className="mt-4">
            <CoverageBar required={main.required} available={main.available} unit={main.baseUnit} label={main.productName} />
          </div>
        </>
      )}

      <p className={`mt-4 rounded-2xl p-4 text-[0.98rem] ${r.status === "AT_RISK" ? "bg-amber text-charcoal" : r.status === "COVERED" ? "bg-sage text-charcoal" : "bg-oat"}`} data-testid="readiness-summary">
        <strong>{r.headline}.</strong>{" "}
        {r.status === "AT_RISK" && main
          ? `About ${formatQty(main.shortage, main.baseUnit)} more ${main.productName.toLowerCase()} may be needed.`
          : r.status === "COVERED" && main
            ? `${main.productName} has about ${formatQty(main.surplus, main.baseUnit)} to spare.`
            : r.summary}
      </p>

      {r.missingEstimates.length > 0 && (
        <p className="mt-3 rounded-xl border border-amber-line bg-amber p-3 text-sm text-charcoal" data-testid="readiness-missing-estimates">
          Still needs checking: {r.missingEstimates.join(", ")} {r.missingEstimates.length === 1 ? "has" : "have"} no material estimate yet.
        </p>
      )}

      {others.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-muted-strong">
          {others.map((l) => (
            <li key={l.productCode}>
              {l.productName}: {formatQty(l.required, l.baseUnit)} needed, {formatQty(l.available, l.baseUnit)} recorded
              {Number(l.shortage) > 0 ? `, about ${formatQty(l.shortage, l.baseUnit)} short` : ", covered"}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <Link href="/entry" className="btn btn-primary px-6">
          <Mic className="size-5" aria-hidden /> Make an entry
        </Link>
        <Link href="/plan" className="btn btn-secondary px-6" data-testid="see-plan">
          See tomorrow&apos;s plan
        </Link>
      </div>
    </section>
  );
}
