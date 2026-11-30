"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { PencilLine } from "lucide-react";
import type { ValidatedDraft } from "@/lib/ledger/types";
import { api } from "@/lib/client/api";
import { unitLabel } from "@/lib/format";

/** Starts a correction of one saved amount. The change is previewed on the review screen before saving. */
export function CorrectLine({ transactionId, productCode, productName, current, baseUnit }: { transactionId: string; productCode: string; productName: string; current: string; baseUnit: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await api<ValidatedDraft>("/api/drafts/validate", {
      body: {
        intent: "CORRECT",
        source: "MANUAL",
        lines: [],
        correction: { targetTransactionId: transactionId, productId: productCode, newQuantity: value, unit: baseUnit },
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/entry/review/${res.data.draftId}`);
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-quiet -ml-3 mt-2" onClick={() => setOpen(true)}>
        <PencilLine className="size-4" aria-hidden /> Correct this amount
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 rounded-2xl bg-oat p-4 sm:flex-row sm:items-end">
      <label htmlFor={id} className="flex-1">
        <span className="font-semibold">
          Correct amount of {productName} ({unitLabel(baseUnit)})
        </span>
        <input id={id} className="field mt-1" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
      </label>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)} disabled={busy}>
          Close
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Checking..." : "Check correction"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral-ink sm:basis-full">
          {error}
        </p>
      )}
    </form>
  );
}
