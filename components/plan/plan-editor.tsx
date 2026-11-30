"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";
import { api } from "@/lib/client/api";

type Requirement = { serviceType: string; productId: string; productName: string; baseUnit: string; unitText: string; quantity: string };

/** Secondary: change tomorrow's sample bookings and the planning estimates. Stock never changes here. */
export function PlanEditor({ services, requirements }: { services: Array<{ serviceType: string; appointments: number }>; requirements: Requirement[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(requirements.map((r) => [`${r.serviceType}|${r.productId}`, r.quantity])));
  const types = [...new Set(requirements.map((r) => r.serviceType))];

  async function run(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    const res = await api(url, { body });
    setBusy(false);
    if (!res.ok) setError(res.error.message);
    else router.refresh();
  }

  return (
    <details className="card px-5 py-4">
      <summary className="font-semibold text-forest">Change tomorrow&apos;s plan</summary>
      <p className="mt-2 text-sm text-muted-strong">Sample bookings and planning estimates. Changing them updates the check above. Stock doesn&apos;t change.</p>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral p-3 text-sm font-semibold text-coral-ink">
          {error}
        </p>
      )}
      <div className="mt-4 space-y-5">
        {types.map((type) => {
          const count = services.find((x) => x.serviceType === type)?.appointments ?? 0;
          return (
            <div key={type} className="rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-bold">{type}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="flex size-10 items-center justify-center rounded-xl border border-line disabled:opacity-40"
                    aria-label={`Remove one ${type} appointment`}
                    disabled={busy || count === 0}
                    onClick={() => void run("/api/plan/appointments", { serviceType: type, change: -1 })}
                  >
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <span className="w-28 text-center text-sm" data-testid={`plan-count-${type}`}>
                    {count} booked
                  </span>
                  <button
                    type="button"
                    className="flex size-10 items-center justify-center rounded-xl border border-line disabled:opacity-40"
                    aria-label={`Book one more ${type} appointment`}
                    disabled={busy}
                    onClick={() => void run("/api/plan/appointments", { serviceType: type, change: 1 })}
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                </div>
              </div>
              <ul className="mt-3 space-y-2">
                {requirements
                  .filter((r) => r.serviceType === type)
                  .map((r) => {
                    const k = `${r.serviceType}|${r.productId}`;
                    return (
                      <li key={k} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="min-w-36 flex-1">{r.productName} per appointment</span>
                        <input
                          className="field min-h-10 w-24 py-1"
                          inputMode="decimal"
                          aria-label={`${r.productName} per ${type} appointment, in ${r.unitText}`}
                          value={values[k] ?? ""}
                          onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                        />
                        <span className="w-14">{r.unitText}</span>
                        <button
                          type="button"
                          className="btn btn-quiet min-h-10 py-1"
                          disabled={busy || values[k] === r.quantity}
                          onClick={() => void run("/api/plan/requirements", { serviceType: type, productId: r.productId, quantity: values[k] })}
                        >
                          Save
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
}
