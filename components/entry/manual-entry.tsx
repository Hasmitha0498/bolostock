"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DraftInput, ValidatedDraft } from "@/lib/ledger/types";
import { api } from "@/lib/client/api";
import { DraftEditor } from "./draft-editor";

type Options = ValidatedDraft["options"];
const INTENTS = [
  { value: "CONSUME", label: "Used" },
  { value: "RECEIVE", label: "Received" },
  { value: "WASTE", label: "Threw away" },
] as const;

/** Accessible typed fallback. Clearly marked as typed, never as voice. */
export function ManualEntry({ options }: { options: Options }) {
  const router = useRouter();
  const [intent, setIntent] = useState<"CONSUME" | "RECEIVE" | "WASTE">("CONSUME");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blank: ValidatedDraft = {
    draftId: "",
    status: "NEEDS_CLARIFICATION",
    intent,
    source: "MANUAL",
    edited: false,
    transcript: null,
    actor: null,
    service: null,
    wasteReason: null,
    lines: [],
    correction: null,
    totalCost: null,
    issues: [],
    expiresAt: "",
    options,
  };

  async function submit(input: DraftInput) {
    setBusy(true);
    setError(null);
    const res = await api<ValidatedDraft>("/api/drafts/validate", { body: { ...input, intent, source: "MANUAL", edited: false } });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/entry/review/${res.data.draftId}`);
  }

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="font-semibold">What happened?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {INTENTS.map((i) => (
            <label key={i.value} className={`flex min-h-12 items-center justify-center rounded-xl border-2 px-3 font-bold ${intent === i.value ? "border-forest bg-sage text-forest" : "border-line bg-surface"}`}>
              <input type="radio" name="intent" value={i.value} checked={intent === i.value} onChange={() => setIntent(i.value)} className="sr-only" />
              {i.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          {error}
        </p>
      )}
      <DraftEditor key={intent} draft={blank} proposal={null} busy={busy} onSubmit={(input) => void submit(input)} submitLabel="Check this entry" />
    </div>
  );
}
