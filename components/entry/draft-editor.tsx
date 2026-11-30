"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { DraftInput, ValidatedDraft } from "@/lib/ledger/types";
import { unitLabel } from "@/lib/format";

type LineState = { productId: string; quantity: string; unit: string };

export function linesFromDraft(draft: ValidatedDraft, proposal: DraftInput | null): LineState[] {
  if (draft.intent === "CORRECT") return [];
  if (draft.lines.length === 0 && proposal?.lines.length) {
    return proposal.lines.map((l) => ({ productId: l.productId ?? "", quantity: l.quantity == null ? "" : String(l.quantity), unit: l.unit ?? "" }));
  }
  return draft.lines.map((l, i) => ({
    productId: l.product?.code ?? "",
    quantity: l.enteredQuantity ?? (proposal?.lines[i]?.quantity != null ? String(proposal.lines[i].quantity) : ""),
    unit: l.enteredUnit ?? l.product?.baseUnit ?? "",
  }));
}

/**
 * "Edit details": change any field and check again. Already valid fields are kept.
 * Produces a new DraftInput that goes through the same server validation.
 */
export function DraftEditor({
  draft,
  proposal,
  onSubmit,
  onClose,
  busy,
  submitLabel = "Check again",
  title = "Edit details",
}: {
  draft: ValidatedDraft;
  proposal: DraftInput | null;
  onSubmit: (input: DraftInput) => void;
  onClose?: () => void;
  busy: boolean;
  submitLabel?: string;
  title?: string | null;
}) {
  const products = draft.options.products;
  const [lines, setLines] = useState<LineState[]>(() => {
    const l = linesFromDraft(draft, proposal);
    return l.length ? l : [{ productId: "", quantity: "", unit: "" }];
  });
  const [actor, setActor] = useState(draft.actor?.code ?? proposal?.actorId ?? "");
  const [service, setService] = useState(draft.service?.reference ?? (proposal?.serviceReference && !draft.issues.some((i) => i.code === "SERVICE_UNKNOWN") ? proposal.serviceReference : ""));
  const [reason, setReason] = useState(draft.wasteReason ?? proposal?.wasteReason ?? "");
  const [newQty, setNewQty] = useState(draft.correction?.newQuantity ?? (proposal?.correction?.newQuantity != null ? String(proposal.correction.newQuantity) : ""));
  const [target, setTarget] = useState(draft.correction?.targetTransactionId ?? proposal?.correction?.targetTransactionId ?? "");

  const isCorrect = draft.intent === "CORRECT";

  function update(i: number, patch: Partial<LineState>) {
    setLines((prev) =>
      prev.map((l, idx) => {
        if (idx !== i) return l;
        const next = { ...l, ...patch };
        if (patch.productId !== undefined) {
          const p = products.find((x) => x.code === patch.productId);
          if (p && !p.units.includes(next.unit)) next.unit = p.baseUnit;
        }
        return next;
      }),
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isCorrect) {
      onSubmit({
        intent: "CORRECT",
        source: draft.source,
        transcript: draft.transcript,
        edited: true,
        lines: [],
        correction: {
          targetTransactionId: target || null,
          targetReference: target ? null : proposal?.correction?.targetReference ?? draft.correction?.serviceReference ?? null,
          productId: draft.correction?.product?.code ?? proposal?.correction?.productId ?? null,
          spokenProduct: proposal?.correction?.spokenProduct ?? null,
          oldQuantity: null,
          newQuantity: newQty,
          unit: draft.correction?.baseUnit ?? proposal?.correction?.unit ?? null,
        },
      });
      return;
    }
    onSubmit({
      intent: draft.intent,
      source: draft.source,
      transcript: draft.transcript,
      edited: true,
      actorId: actor || null,
      serviceReference: service || null,
      wasteReason: draft.intent === "WASTE" ? reason : null,
      lines: lines.map((l) => ({ productId: l.productId || null, quantity: l.quantity, unit: l.unit || null })),
    });
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-5" aria-label={title ?? "Entry details"}>
      {title && <h2 className="text-lg font-bold">{title}</h2>}

      {isCorrect ? (
        <div className="space-y-4">
          {draft.correction?.candidates.length ? (
            <fieldset>
              <legend className="font-semibold">Which entry?</legend>
              <div className="mt-2 space-y-2">
                {draft.correction.candidates.map((c) => (
                  <label key={c.lineId} className="flex min-h-12 items-center gap-3 rounded-xl border border-line p-3">
                    <input type="radio" name="target" value={c.transactionId} checked={target === c.transactionId} onChange={() => setTarget(c.transactionId)} className="size-5 accent-forest" />
                    <span>
                      {c.summary} <span className="text-sm text-muted-strong">({new Date(c.confirmedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })})</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <label className="block">
            <span className="font-semibold">New amount{draft.correction?.baseUnit ? ` (${unitLabel(draft.correction.baseUnit)})` : ""}</span>
            <input className="field mt-1" inputMode="decimal" value={newQty} onChange={(e) => setNewQty(e.target.value)} required />
          </label>
        </div>
      ) : (
        <>
          <fieldset className="space-y-3">
            <legend className="font-semibold">Products</legend>
            {lines.map((l, i) => {
              const p = products.find((x) => x.code === l.productId);
              return (
                <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
                  <label className="col-span-2 sm:col-span-1">
                    <span className="text-sm text-muted-strong">Product</span>
                    <select className="field mt-1" value={l.productId} onChange={(e) => update(i, { productId: e.target.value })} required>
                      <option value="">Choose a product</option>
                      {products.map((x) => (
                        <option key={x.code} value={x.code}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="text-sm text-muted-strong">Amount</span>
                    <input className="field mt-1" inputMode="decimal" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} required aria-label={`Amount for line ${i + 1}`} />
                  </label>
                  <label>
                    <span className="text-sm text-muted-strong">Unit</span>
                    <select className="field mt-1" value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} required>
                      {!p && <option value="">Unit</option>}
                      {(p?.units ?? []).map((u) => (
                        <option key={u} value={u}>
                          {unitLabel(u)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {lines.length > 1 && (
                    <button type="button" className="mt-6 flex size-12 items-center justify-center self-start rounded-xl text-coral-ink hover:bg-coral" onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))} aria-label={`Remove line ${i + 1}`}>
                      <Trash2 className="size-5" aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
            <button type="button" className="btn btn-quiet" onClick={() => setLines((prev) => [...prev, { productId: "", quantity: "", unit: "" }])}>
              <Plus className="size-4" aria-hidden /> Add another product
            </button>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="font-semibold">Who</span>
              <select className="field mt-1" value={actor} onChange={(e) => setActor(e.target.value)}>
                <option value="">Not specified</option>
                {draft.options.employees.map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            {draft.intent === "CONSUME" && (
              <label>
                <span className="font-semibold">Service</span>
                <select className="field mt-1" value={service} onChange={(e) => setService(e.target.value)}>
                  <option value="">No service</option>
                  {draft.options.services.map((s) => (
                    <option key={s.reference} value={s.reference}>
                      Service {s.reference}
                      {s.employeeName ? ` (${s.employeeName})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {draft.intent === "WASTE" && (
              <label>
                <span className="font-semibold">Why was it thrown away?</span>
                <input className="field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: spilled" required maxLength={200} />
              </label>
            )}
          </div>
        </>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {onClose && (
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Checking..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
