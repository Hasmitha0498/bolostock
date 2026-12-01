"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CircleAlert, Mic, PencilLine, TriangleAlert } from "lucide-react";
import type { CommitResult, DraftInput, DraftIssue, UndoCommitResult, UndoDraft, ValidatedDraft } from "@/lib/ledger/types";
import type { PlanCommitResult, PlanDraft } from "@/lib/plan/types";
import { api, newIdempotencyKey } from "@/lib/client/api";
import { formatBookingDay, formatClock, formatDateTime, formatQty, formatRupees, relativeDayLabel, unitLabel } from "@/lib/format";
import { DraftEditor } from "./draft-editor";
import { PlanSuccessView, SuccessView, UndoSuccessView } from "./success-view";

const INTENT_LABEL: Record<ValidatedDraft["intent"], string> = {
  CONSUME: "Used products",
  RECEIVE: "Stock received",
  WASTE: "Thrown away",
  CORRECT: "Correct an earlier entry",
};

const SOURCE_LABEL: Record<ValidatedDraft["source"], string> = {
  VOICE: "Heard by voice",
  SIMULATOR: "Development simulator (not live speech)",
  MANUAL: "Typed in",
};

function IssueList({ issues }: { issues: DraftIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {issues.map((i, n) => {
        const err = i.severity === "error";
        const Icon = err ? CircleAlert : TriangleAlert;
        return (
          <li key={`${i.code}-${n}`} className={`flex gap-2 rounded-xl px-3 py-2 text-[0.95rem] font-semibold ${err ? "bg-coral text-coral-ink" : "bg-amber text-amber-ink"}`}>
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{i.message}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ReviewScreen({
  draft,
  proposal,
  voiceLive,
  committed,
  expired,
}: {
  draft: ValidatedDraft;
  proposal: DraftInput | null;
  voiceLive: boolean;
  committed: CommitResult | null;
  /** Decided by the server when the page loads. Commit re-checks expiry anyway. */
  expired: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState<CommitResult | null>(committed);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<{ message: string; uncertain: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  // One key per draft: retries after a network failure can never save twice.
  const keyRef = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (result) document.getElementById("saved-title")?.focus();
  }, [result]);

  if (result) return <SuccessView result={result} draft={draft} />;

  const ready = draft.status === "READY" && !expired;
  const globalIssues = draft.issues.filter((i) => i.lineIndex === undefined);
  const errors = draft.issues.filter((i) => i.severity === "error").length;

  async function confirm() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    const res = await api<CommitResult>("/api/transactions/commit", { body: { draftId: draft.draftId, idempotencyKey: keyRef.current } });
    setSaving(false);
    if (res.ok) {
      setResult(res.data);
      router.refresh();
      return;
    }
    setError({
      message:
        res.error.code === "NETWORK_ERROR"
          ? "We couldn't confirm the save because the connection dropped. Your entry may not be saved yet. Try again: it will not be saved twice."
          : res.error.message,
      uncertain: res.error.code === "NETWORK_ERROR" || res.error.code === "SERVER_ERROR",
    });
  }

  async function revalidate(input: DraftInput) {
    setChecking(true);
    setError(null);
    const res = await api<ValidatedDraft>("/api/drafts/validate", { body: input });
    setChecking(false);
    if (!res.ok) {
      setError({ message: res.error.message, uncertain: false });
      return;
    }
    router.replace(`/entry/review/${res.data.draftId}`);
  }

  function chooseProduct(lineIndex: number, code: string) {
    const base: DraftInput = proposal ?? { intent: draft.intent, source: draft.source, lines: [] };
    if (draft.intent === "CORRECT") {
      void revalidate({ ...base, edited: true, correction: { ...(base.correction ?? {}), productId: code } });
      return;
    }
    void revalidate({
      ...base,
      edited: true,
      lines: base.lines.map((l, i) => (i === lineIndex ? { ...l, productId: code, alternatives: undefined } : l)),
    });
  }

  function chooseTarget(transactionId: string) {
    const base: DraftInput = proposal ?? { intent: "CORRECT", source: draft.source, lines: [] };
    void revalidate({
      ...base,
      edited: true,
      correction: { ...(base.correction ?? {}), targetTransactionId: transactionId, targetReference: null, oldQuantity: null, productId: draft.correction?.product?.code ?? base.correction?.productId ?? null },
    });
  }

  async function cancel() {
    await api(`/api/drafts/${draft.draftId}/cancel`, { body: {} });
    router.push("/entry");
  }

  const c = draft.correction;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="label-caps text-muted-strong">{INTENT_LABEL[draft.intent]}</p>
        <h1 ref={headingRef} className="mt-1 text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-[2.25rem]">
          Is this correct?
        </h1>
        {(draft.actor || draft.service) && (
          <p className="mt-1 text-lg font-semibold text-charcoal">
            {[draft.actor?.name, draft.service ? `Service ${draft.service.reference}` : null].filter(Boolean).join(" | ")}
          </p>
        )}
      </header>

      {draft.transcript && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-muted-strong">{SOURCE_LABEL[draft.source]}</p>
          <p className="mt-1 text-[1.05rem]">&ldquo;{draft.transcript}&rdquo;</p>
        </div>
      )}
      {!draft.transcript && draft.source === "MANUAL" && <p className="text-sm font-semibold text-muted-strong">Typed in</p>}

      {/* Lines */}
      {draft.intent !== "CORRECT" && (
        <section aria-label="Products" className="card divide-y divide-line">
          {draft.lines.map((l) => {
            const lineIssues = draft.issues.filter((i) => i.lineIndex === l.index);
            const hasError = lineIssues.some((i) => i.severity === "error");
            return (
              <div key={l.index} className={`p-5 ${hasError ? "bg-[#fffaf8]" : ""}`} data-testid={`review-line-${l.index}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-bold">{l.product?.name ?? (l.spokenProduct ? `"${l.spokenProduct}"` : "Product not clear")}</p>
                    {l.product && l.spokenProduct && l.spokenProduct.toLowerCase() !== l.product.shortName.toLowerCase() && (
                      <p className="text-sm text-muted-strong">We heard &ldquo;{l.spokenProduct}&rdquo;</p>
                    )}
                  </div>
                  <p className="text-right text-2xl font-extrabold">
                    {l.baseQuantity && l.product ? formatQty(l.baseQuantity, l.product.baseUnit) : l.enteredQuantity ? `${l.enteredQuantity} ${l.enteredUnit ? unitLabel(l.enteredUnit, l.enteredQuantity) : ""}` : "Amount missing"}
                  </p>
                </div>
                {l.conversionText && (
                  <p className="mt-2 inline-block rounded-lg bg-sage px-3 py-1 text-[0.95rem] font-semibold text-forest" data-testid="conversion">
                    {l.conversionText}
                  </p>
                )}
                {l.product && l.stockBefore && l.stockAfter && (
                  <p className="mt-2 text-[0.95rem] text-charcoal">
                    Stock: {formatQty(l.stockBefore, l.product.baseUnit)} → <strong>{formatQty(l.stockAfter, l.product.baseUnit)}</strong> after you confirm
                  </p>
                )}
                {l.lineCost && l.unitCost && l.product && (
                  <p className="text-sm text-muted-strong">
                    {formatRupees(l.lineCost)} at {formatRupees(l.unitCost)} per {unitLabel(l.product.baseUnit, 1)}
                  </p>
                )}
                <IssueList issues={lineIssues} />
                {l.candidates.length > 0 && (
                  <div className="mt-3">
                    <p className="font-semibold">Did you mean:</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {l.candidates.map((cand) => (
                        <button key={cand.code} type="button" className="btn btn-secondary min-h-11 py-2" disabled={checking} onClick={() => chooseProduct(l.index, cand.code)}>
                          {cand.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {draft.wasteReason !== null && draft.intent === "WASTE" && (
            <div className="p-5">
              <p className="text-sm text-muted-strong">Reason</p>
              <p className="font-bold">{draft.wasteReason}</p>
            </div>
          )}
          {draft.totalCost && (
            <div className="flex items-center justify-between gap-3 p-5">
              <span className="font-semibold">{draft.intent === "RECEIVE" ? "Value of stock received" : draft.intent === "WASTE" ? "Value of product wasted" : "Product cost"}</span>
              <span className="text-2xl font-extrabold text-forest" data-testid="draft-cost">
                {formatRupees(draft.totalCost)}
              </span>
            </div>
          )}
          {draft.service && draft.intent === "CONSUME" && draft.totalCost && (
            <p className="px-5 py-4 text-[0.95rem] text-charcoal" data-testid="service-cost-change">
              Service {draft.service.reference} product cost: {formatRupees(draft.service.currentCost)} → <strong>{formatRupees(draft.service.costAfter)}</strong>
            </p>
          )}
        </section>
      )}

      {/* Correction */}
      {draft.intent === "CORRECT" && (
        <section aria-label="Correction" className="card p-5">
          {c?.targetSummary && (
            <p className="text-[0.95rem] text-muted-strong">
              Correcting: {c.targetSummary}
              {c.serviceReference ? ` for service ${c.serviceReference}` : ""}
              {c.targetConfirmedAt ? `, ${formatDateTime(c.targetConfirmedAt)}` : ""}
            </p>
          )}
          {c?.product && <p className="mt-1 text-lg font-bold">{c.product.name}</p>}
          {c?.previousQuantity && c.newQuantity && c.baseUnit && (
            <dl className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-oat p-3">
                <dt className="text-sm text-muted-strong">Previous amount</dt>
                <dd className="text-xl font-bold">{formatQty(c.previousQuantity, c.baseUnit)}</dd>
              </div>
              <div className="rounded-2xl bg-sage p-3">
                <dt className="text-sm text-forest">New amount</dt>
                <dd className="text-xl font-extrabold text-forest">{formatQty(c.newQuantity, c.baseUnit)}</dd>
              </div>
              <div className="rounded-2xl bg-oat p-3">
                <dt className="text-sm text-muted-strong">Difference</dt>
                <dd className="text-xl font-bold">
                  {Number(c.difference) > 0 ? "+" : ""}
                  {formatQty(c.difference!, c.baseUnit)}
                </dd>
              </div>
            </dl>
          )}
          {c?.stockBefore && c.stockAfter && c.baseUnit && (
            <p className="mt-4">
              Stock left: {formatQty(c.stockBefore, c.baseUnit)} → <strong>{formatQty(c.stockAfter, c.baseUnit)}</strong>
            </p>
          )}
          {c?.costBefore && c.costAfter && (
            <p className="mt-1" data-testid="correction-cost">
              {c.serviceReference ? `Product cost for service ${c.serviceReference}` : "Recorded value of this entry"}: {formatRupees(c.costBefore)} →{" "}
              <strong>{formatRupees(c.costAfter)}</strong>
            </p>
          )}
          <p className="mt-3 text-sm text-muted-strong">The original entry stays in your history. This saves a linked correction.</p>
          {c && c.candidates.length > 0 && (
            <div className="mt-4">
              <p className="font-semibold">Choose the entry to correct:</p>
              <div className="mt-2 space-y-2">
                {c.candidates.map((cand) => (
                  <button key={cand.lineId} type="button" disabled={checking} onClick={() => chooseTarget(cand.transactionId)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-line p-3 text-left hover:border-forest">
                    <span>
                      {cand.summary}
                      <span className="block text-sm text-muted-strong">{formatDateTime(cand.confirmedAt)}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          )}
          {c?.product === null && draft.lines.length === 0 && null}
        </section>
      )}

      <IssueList issues={globalIssues} />
      {expired && (
        <p role="alert" className="rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          This entry is too old to save. Nothing was saved. Please check it again or make a new entry.
        </p>
      )}

      {error && (
        <div role="alert" className={`rounded-2xl p-4 font-semibold ${error.uncertain ? "bg-amber text-amber-ink" : "bg-coral text-coral-ink"}`}>
          {error.message}
        </div>
      )}

      {editing && (
        <DraftEditor draft={draft} proposal={proposal} busy={checking} onSubmit={(input) => void revalidate(input)} onClose={() => setEditing(false)} />
      )}

      <div className="space-y-3">
        <button type="button" className="btn btn-primary w-full text-lg" disabled={!ready || saving} onClick={() => void confirm()} data-testid="confirm-save">
          {saving ? "Saving..." : "Confirm and save"}
        </button>
        {!ready && !expired && (
          <p className="text-center text-sm font-semibold text-coral-ink">
            {errors === 1 ? "One detail needs" : `${errors} details need`} checking before you can save.
          </p>
        )}
        <div className={`grid grid-cols-1 gap-3 ${voiceLive ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          {voiceLive && (
            <Link href="/entry" className="btn btn-secondary">
              <Mic className="size-4" aria-hidden /> Correct by voice
            </Link>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            <PencilLine className="size-4" aria-hidden /> Edit details
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void cancel()} disabled={saving}>
            Cancel
          </button>
        </div>
        <p className="text-center text-sm font-semibold text-muted-strong">Your stock changes only after you confirm.</p>
      </div>
    </div>
  );
}

/** Half-hour slots within opening hours (8:00 AM to 9:30 PM) for bookings whose time wasn't heard. */
const TIME_SLOTS = Array.from({ length: 28 }, (_, i) => {
  const minutes = 8 * 60 + i * 30;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const value = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const label = `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  return { value, label };
});

const PLAN_LABEL: Record<PlanDraft["kind"], string> = {
  BOOK: "Book appointments",
  CANCEL_BOOKING: "Cancel an appointment",
  SET_RECIPE: "What one appointment uses",
};

/** Review variant for plan changes (book or cancel appointments, set a recipe). The plan changes only after Confirm. */
export function PlanReviewScreen({
  draft,
  voiceLive,
  committed,
  expired,
}: {
  draft: PlanDraft;
  voiceLive: boolean;
  committed: PlanCommitResult | null;
  expired: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState<PlanCommitResult | null>(committed);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; uncertain: boolean } | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    if (result) document.getElementById("saved-title")?.focus();
  }, [result]);

  if (result) return <PlanSuccessView result={result} draft={draft} />;

  const ready = draft.status === "READY" && !expired;
  const globalIssues = draft.issues.filter((i) => i.lineIndex === undefined);
  const errors = draft.issues.filter((i) => i.severity === "error").length;
  const book = draft.kind === "BOOK";
  const missingTimes = book && !expired ? draft.appointments.filter((a) => !a.at) : [];
  async function applyTimes() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const res = await api<PlanDraft>(`/api/plan/drafts/${draft.draftId}/times`, { body: { times: chosen } });
    setSaving(false);
    if (res.ok) router.replace(`/entry/review/${res.data.draftId}`);
    else setError({ message: res.error.message, uncertain: false });
  }

  async function confirm() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    const res = await api<PlanCommitResult>("/api/transactions/commit", { body: { draftId: draft.draftId, idempotencyKey: keyRef.current } });
    setSaving(false);
    if (res.ok) {
      setResult(res.data);
      router.refresh();
      return;
    }
    setError({
      message:
        res.error.code === "NETWORK_ERROR"
          ? "We couldn't confirm the save because the connection dropped. Your change may not be saved yet. Try again: it will not be saved twice."
          : res.error.message,
      uncertain: res.error.code === "NETWORK_ERROR" || res.error.code === "SERVER_ERROR",
    });
  }

  async function cancel() {
    await api(`/api/drafts/${draft.draftId}/cancel`, { body: {} });
    router.push("/entry");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="label-caps text-muted-strong">{PLAN_LABEL[draft.kind]}</p>
        <h1 className="mt-1 text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-[2.25rem]">Is this correct?</h1>
      </header>

      {draft.transcript && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-muted-strong">{draft.source === "VOICE" ? "Heard by voice" : "Development simulator (not live speech)"}</p>
          <p className="mt-1 text-[1.05rem]">&ldquo;{draft.transcript}&rdquo;</p>
        </div>
      )}

      {draft.appointments.length > 0 && (
        <section aria-label="Appointments" className="card divide-y divide-line">
          {!book && draft.appointments.length > 1 && <p className="p-5 font-semibold">These appointments match:</p>}
          {draft.appointments.map((a) => {
            const lineIssues = draft.issues.filter((i) => i.lineIndex === a.index);
            return (
              <div key={a.index} className={`p-5 ${lineIssues.some((i) => i.severity === "error") ? "bg-[#fffaf8]" : ""}`} data-testid={`review-appointment-${a.index}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-bold">{a.serviceType}</p>
                    {a.reference && <p className="text-sm text-muted-strong">Service {a.reference}</p>}
                  </div>
                  {a.at ? (
                    <p className="text-right">
                      <span className="block text-sm font-semibold text-muted-strong" data-testid="appointment-day">
                        {formatBookingDay(a.at)}
                      </span>
                      <span className="text-2xl font-extrabold" data-testid="appointment-time">
                        {formatClock(a.at)}
                      </span>
                    </p>
                  ) : book && !expired ? (
                    <label className="text-right">
                      <span className="block text-sm font-semibold text-muted-strong">Choose a time</span>
                      <select
                        value={chosen[String(a.index)] ?? ""}
                        onChange={(e) => setChosen((c) => ({ ...c, [String(a.index)]: e.target.value }))}
                        className="mt-1 min-h-11 rounded-xl border border-line bg-white px-3 font-semibold"
                        data-testid={`choose-time-${a.index}`}
                      >
                        <option value="">Time</option>
                        {TIME_SLOTS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="text-right text-2xl font-extrabold">Time not clear</p>
                  )}
                </div>
                <IssueList issues={lineIssues} />
              </div>
            );
          })}
        </section>
      )}

      {missingTimes.length > 0 && (
        <div className="rounded-2xl border border-sage-strong bg-sage p-4">
          <p className="font-semibold">
            {missingTimes.length === 1 ? "Choose a time for the booking above," : "Choose a time for each booking above,"} then check it again.
          </p>
          <button
            type="button"
            className="btn btn-primary mt-3"
            disabled={saving || missingTimes.some((a) => !chosen[String(a.index)])}
            onClick={() => void applyTimes()}
            data-testid="use-times"
          >
            {saving ? "Checking..." : "Use these times"}
          </button>
        </div>
      )}
      {draft.recipe && <RecipeReview draft={draft} recipe={draft.recipe} />}

      <IssueList issues={globalIssues} />
      {expired && (
        <p role="alert" className="rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          This entry is too old to save. Nothing was saved. Please make it again.
        </p>
      )}
      {error && (
        <div role="alert" className={`rounded-2xl p-4 font-semibold ${error.uncertain ? "bg-amber text-amber-ink" : "bg-coral text-coral-ink"}`}>
          {error.message}
        </div>
      )}

      <div className="space-y-3">
        <button type="button" className="btn btn-primary w-full text-lg" disabled={!ready || saving} onClick={() => void confirm()} data-testid="confirm-save">
          {saving ? "Saving..." : "Confirm and save"}
        </button>
        {!ready && !expired && errors > 0 && (
          <p className="text-center text-sm font-semibold text-coral-ink">
            {errors === 1 ? "One detail needs" : `${errors} details need`} checking before you can save.
          </p>
        )}
        <div className={`grid grid-cols-1 gap-3 ${voiceLive ? "sm:grid-cols-2" : ""}`}>
          {voiceLive && (
            <Link href="/entry" className="btn btn-secondary">
              <Mic className="size-4" aria-hidden /> Say it again
            </Link>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => void cancel()} disabled={saving}>
            Cancel
          </button>
        </div>
        <p className="text-center text-sm font-semibold text-muted-strong">Your plan changes only after you confirm. Stock doesn&apos;t change.</p>
      </div>
    </div>
  );
}

/** Recipe variant: each product's new amount per appointment next to its current one, and what stays as it is. */
function RecipeReview({ draft, recipe }: { draft: PlanDraft; recipe: NonNullable<PlanDraft["recipe"]> }) {
  return (
    <section aria-label="Amounts per appointment" className="card divide-y divide-line">
      <div className="flex flex-wrap items-center justify-between gap-2 p-5">
        <div>
          <p className="text-sm text-muted-strong">For one appointment of</p>
          <p className="text-lg font-bold" data-testid="recipe-service">
            {recipe.serviceType || "Service not clear"}
          </p>
        </div>
        {recipe.newServiceType && (
          <span className="chip bg-amber px-3 py-1 text-sm text-amber-ink" data-testid="recipe-new-service">
            New service
          </span>
        )}
      </div>
      {recipe.lines.map((l) => {
        const lineIssues = draft.issues.filter((i) => i.lineIndex === l.index);
        const unit = l.product?.baseUnit;
        const same = l.quantity !== null && l.previous !== null && Number(l.quantity) === Number(l.previous);
        return (
          <div key={l.index} className={`p-5 ${lineIssues.some((i) => i.severity === "error") ? "bg-[#fffaf8]" : ""}`} data-testid={`recipe-line-${l.index}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-bold">{l.product?.shortName ?? (l.spokenProduct ? `"${l.spokenProduct}"` : "Product not clear")}</p>
                {l.conversionText && <p className="text-sm text-muted-strong">{l.conversionText}</p>}
              </div>
              <p className="text-right">
                <span className="text-2xl font-extrabold" data-testid="recipe-new">
                  {l.quantity !== null && unit ? formatQty(l.quantity, unit) : l.enteredQuantity ? `${l.enteredQuantity} ${l.enteredUnit ?? ""}`.trim() : "Amount not clear"}
                </span>
                {unit && (
                  <span className="block text-sm font-semibold text-muted-strong" data-testid="recipe-previous">
                    {same ? "No change" : l.previous !== null ? `was ${formatQty(l.previous, unit)}` : "Not used before"}
                  </span>
                )}
              </p>
            </div>
            <IssueList issues={lineIssues} />
            {l.candidates.length > 0 && (
              <div className="mt-3">
                <p className="font-semibold">Which one? Say it again with its name:</p>
                <ul className="mt-2 flex flex-wrap gap-2" data-testid={`recipe-candidates-${l.index}`}>
                  {l.candidates.map((cand) => (
                    <li key={cand.code} className="chip bg-oat px-3 py-1 text-sm">
                      {cand.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
      {recipe.kept.length > 0 && (
        <div className="p-5" data-testid="recipe-kept">
          <p className="text-sm font-semibold text-muted-strong">Stays as it is</p>
          <p className="mt-1">{recipe.kept.map((k) => `${k.shortName} ${formatQty(k.quantity, k.baseUnit)}`).join(", ")}</p>
        </div>
      )}
    </section>
  );
}

/** "3:10 PM", or "Tue 2 Dec, 3:10 PM" when it wasn't today. */
function whenText(iso: string) {
  return relativeDayLabel(iso) === "Today" ? formatClock(iso) : `${formatBookingDay(iso)}, ${formatClock(iso)}`;
}

/** Review variant for undo: the entry being undone and each product's balance before and after. Stock changes only after Confirm. */
export function UndoReviewScreen({
  draft,
  voiceLive,
  committed,
  expired,
}: {
  draft: UndoDraft;
  voiceLive: boolean;
  committed: UndoCommitResult | null;
  expired: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState<UndoCommitResult | null>(committed);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; uncertain: boolean } | null>(null);
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    if (result) document.getElementById("saved-title")?.focus();
  }, [result]);

  if (result) return <UndoSuccessView result={result} draft={draft} />;

  const ready = draft.status === "READY" && !expired;
  const errors = draft.issues.filter((i) => i.severity === "error").length;

  async function confirm() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    keyRef.current ??= newIdempotencyKey();
    const res = await api<UndoCommitResult>("/api/transactions/commit", { body: { draftId: draft.draftId, idempotencyKey: keyRef.current } });
    setSaving(false);
    if (res.ok) {
      setResult(res.data);
      router.refresh();
      return;
    }
    setError({
      message:
        res.error.code === "NETWORK_ERROR"
          ? "We couldn't confirm the save because the connection dropped. The undo may not be saved yet. Try again: it will not be saved twice."
          : res.error.message,
      uncertain: res.error.code === "NETWORK_ERROR" || res.error.code === "SERVER_ERROR",
    });
  }

  async function cancel() {
    await api(`/api/drafts/${draft.draftId}/cancel`, { body: {} });
    router.push("/entry");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="label-caps text-muted-strong">Undo the last stock update</p>
        <h1 className="mt-1 text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-[2.25rem]">Is this correct?</h1>
      </header>

      {draft.transcript && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-muted-strong">{draft.source === "VOICE" ? "Heard by voice" : "Development simulator (not live speech)"}</p>
          <p className="mt-1 text-[1.05rem]">&ldquo;{draft.transcript}&rdquo;</p>
        </div>
      )}

      <section aria-label="Entry to undo" className="card divide-y divide-line">
        <div className="p-5">
          <p className="text-lg font-bold" data-testid="undo-target">
            Undo: {draft.target.summary} at {whenText(draft.target.confirmedAt)}
          </p>
          <p className="mt-1 text-sm text-muted-strong">An undo entry is added. The original stays in the history, marked as undone.</p>
        </div>
        {draft.lines.map((l) => (
          <div key={l.code} className="p-5" data-testid={`undo-line-${l.code}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-bold">{l.name}</p>
                <p className="text-sm text-muted-strong">Entered as {l.entered}</p>
              </div>
              <p className="text-right">
                <span className="block text-sm font-semibold text-muted-strong">Stock</span>
                <span className="text-2xl font-extrabold" data-testid="undo-balance">
                  {formatQty(l.before, l.baseUnit)} → {formatQty(l.after, l.baseUnit)}
                </span>
              </p>
            </div>
          </div>
        ))}
      </section>

      <IssueList issues={draft.issues} />
      {expired && (
        <p role="alert" className="rounded-xl bg-coral p-3 font-semibold text-coral-ink">
          This entry is too old to save. Nothing was saved. Please make it again.
        </p>
      )}
      {error && (
        <div role="alert" className={`rounded-2xl p-4 font-semibold ${error.uncertain ? "bg-amber text-amber-ink" : "bg-coral text-coral-ink"}`}>
          {error.message}
        </div>
      )}

      <div className="space-y-3">
        <button type="button" className="btn btn-primary w-full text-lg" disabled={!ready || saving} onClick={() => void confirm()} data-testid="confirm-save">
          {saving ? "Saving..." : "Confirm and undo"}
        </button>
        {!ready && !expired && errors > 0 && <p className="text-center text-sm font-semibold text-coral-ink">This entry can&apos;t be undone.</p>}
        <div className={`grid grid-cols-1 gap-3 ${voiceLive ? "sm:grid-cols-2" : ""}`}>
          {voiceLive && (
            <Link href="/entry" className="btn btn-secondary">
              <Mic className="size-4" aria-hidden /> Say it again
            </Link>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => void cancel()} disabled={saving}>
            Cancel
          </button>
        </div>
        <p className="text-center text-sm font-semibold text-muted-strong">Your stock changes only after you confirm.</p>
      </div>
    </div>
  );
}
