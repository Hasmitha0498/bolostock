"use client";

import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { api } from "@/lib/client/api";

/** Secondary control. Restores the original sample salon for this visitor only, after confirmation. */
export function ResetDemoButton({ compact = false }: { compact?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reset() {
    setBusy(true);
    setError(null);
    const result = await api<{ reset: boolean }>("/api/demo/reset", { method: "POST", body: {} });
    setBusy(false);
    if (!result.ok) {
      setError(`${result.error.message}`);
      return;
    }
    dialogRef.current?.close();
    // A full reload so every screen and cached view starts from the fresh sample salon.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional hard reload after reset
    window.location.assign("/demo");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
        className={
          compact
            ? "flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted-strong"
            : "flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-strong hover:bg-oat"
        }
        aria-label="Reset demo"
      >
        <RotateCcw className="size-4" aria-hidden />
        {!compact && "Reset demo"}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="reset-title"
        className="m-auto w-[min(92vw,28rem)] rounded-3xl border border-line bg-surface p-6 text-charcoal backdrop:bg-charcoal/40"
      >
        <h2 id="reset-title" className="text-xl font-bold">
          Reset the sample salon?
        </h2>
        <p className="mt-3 text-muted-strong">
          This removes the entries you made and brings back the original sample stock. Other visitors are not affected.
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-coral p-3 text-sm font-semibold text-coral-ink">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => dialogRef.current?.close()} disabled={busy}>
            Keep my entries
          </button>
          <button type="button" className="btn btn-primary" onClick={reset} disabled={busy}>
            {busy ? "Resetting..." : "Reset demo"}
          </button>
        </div>
      </dialog>
    </>
  );
}
