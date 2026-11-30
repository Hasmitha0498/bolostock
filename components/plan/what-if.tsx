"use client";

import { useState } from "react";
import type { Readiness } from "@/lib/analytics/readiness";
import { api } from "@/lib/client/api";
import { formatQty } from "@/lib/format";

/** "What if we add one more?" Asks the server for a hypothetical result. Nothing is booked or saved. */
export function WhatIf({ serviceTypes, defaultType }: { serviceTypes: string[]; defaultType: string }) {
  const [type, setType] = useState(defaultType);
  const [result, setResult] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setError(null);
    const res = await api<Readiness>(`/api/readiness?extra=1&serviceType=${encodeURIComponent(type)}`);
    setBusy(false);
    if (res.ok) setResult(res.data);
    else setError(res.error.message);
  }

  const short = result?.lines.find((l) => Number(l.shortage) > 0);
  const main = short ?? result?.lines[0];

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="whatif-title">
      <h2 id="whatif-title" className="text-lg font-bold">
        Can we take one more appointment?
      </h2>
      <p className="mt-1 text-muted-strong">Check before you say yes. This is a what-if: nothing is booked and stock doesn&apos;t change.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        {serviceTypes.length > 1 && (
          <label className="flex-1">
            <span className="text-sm font-semibold">Service</span>
            <select
              className="field mt-1"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setResult(null);
              }}
            >
              {serviceTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="btn btn-secondary" onClick={() => void check()} disabled={busy} data-testid="what-if">
          {busy ? "Checking..." : `What if we add one more ${type.toLowerCase()}?`}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          {error}
        </p>
      )}
      {result && main && (
        <div aria-live="polite" className={`mt-4 rounded-2xl border p-4 ${short ? "border-amber-line bg-amber" : "border-sage-strong bg-sage"}`} data-testid="what-if-result">
          <p className="label-caps text-muted-strong">What-if, not booked</p>
          <p className="mt-1 font-bold">
            {result.services.find((x) => x.serviceType === type)?.appointments ?? 1} {type.toLowerCase()} appointments would need {formatQty(main.required, main.baseUnit)} of{" "}
            {main.productName.toLowerCase()}.
          </p>
          <p className="mt-1">
            You have {formatQty(main.available, main.baseUnit)} recorded,{" "}
            {short ? <strong>so you&apos;d be about {formatQty(main.shortage, main.baseUnit)} short.</strong> : <strong>so it still looks covered.</strong>}
          </p>
        </div>
      )}
    </section>
  );
}
