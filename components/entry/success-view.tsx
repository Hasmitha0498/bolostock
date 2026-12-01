import Link from "next/link";
import { ArrowRight, CalendarClock, CircleCheck, ClipboardList, Keyboard, Mic, PackageMinus, ShoppingBag } from "lucide-react";
import type { CommitResult, UndoCommitResult, UndoDraft, ValidatedDraft } from "@/lib/ledger/types";
import type { PlanCommitResult, PlanDraft } from "@/lib/plan/types";
import { formatBookingDay, formatClock, formatQty, formatRupees } from "@/lib/format";
import { CountTo } from "./count-to";

function joinList(items: string[]) {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** One plain sentence describing the entry, for when there is no spoken transcript. */
function describe(draft: ValidatedDraft): string {
  const items = draft.lines
    .filter((l) => l.product && l.enteredQuantity)
    .map((l) => `${formatQty(l.enteredQuantity!, l.enteredUnit ?? l.product!.baseUnit)} of ${l.product!.shortName}`);
  const who = draft.actor?.name;
  const service = draft.service ? ` for service ${draft.service.reference}` : "";
  switch (draft.intent) {
    case "CONSUME":
      return `${who ?? "The team"} used ${joinList(items)}${service}.`;
    case "RECEIVE":
      return `Received ${joinList(items)}.`;
    case "WASTE":
      return `Threw away ${joinList(items)}${draft.wasteReason ? `. Reason: ${draft.wasteReason.toLowerCase()}` : ""}.`;
    case "CORRECT": {
      const c = draft.correction;
      return c?.product && c.previousQuantity && c.newQuantity && c.baseUnit
        ? `Corrected ${c.product.shortName}${c.serviceReference ? ` on service ${c.serviceReference}` : ""} from ${formatQty(c.previousQuantity, c.baseUnit)} to ${formatQty(c.newQuantity, c.baseUnit)}.`
        : "Corrected an earlier entry.";
    }
  }
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="relative pl-12" aria-labelledby={`step-${n}`}>
      <span aria-hidden className="absolute left-0 top-0 flex size-8 items-center justify-center rounded-full bg-forest text-sm font-extrabold text-white">
        {n}
      </span>
      <h2 id={`step-${n}`} className="label-caps pt-1.5 text-muted-strong">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * Shown only after the server confirms the database transaction committed.
 * Tells the whole story in three steps: what was said, what changed, what it means for the business.
 */
export function SuccessView({ result, draft }: { result: CommitResult; draft?: ValidatedDraft | null }) {
  const count = result.changes.length;
  const o = result.outlook;
  const spoken = draft?.source === "VOICE" && draft.transcript;
  const sourceLabel = !draft ? null : draft.source === "VOICE" ? "By voice" : draft.source === "SIMULATOR" ? "Development simulator (not live speech)" : "Typed in";
  const SourceIcon = draft?.source === "VOICE" ? Mic : Keyboard;
  const moneyChanged = o && o.moneyBefore !== o.moneyAfter;

  return (
    <div className="mx-auto max-w-3xl space-y-7" data-testid="success-view">
      <header className="flex items-start gap-3">
        <CircleCheck className="mt-1 size-8 shrink-0 text-forest" aria-hidden />
        <div>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.1rem]" tabIndex={-1} id="saved-title">
            Saved. Your stock is updated.
          </h1>
          <p className="mt-1 text-lg text-muted-strong">
            {count} {count === 1 ? "product" : "products"} updated.
            {result.replayed && " This entry had already been saved, so nothing was added twice."}
          </p>
        </div>
      </header>

      <div className="relative space-y-7 before:absolute before:bottom-4 before:left-4 before:top-8 before:w-0.5 before:bg-sage-strong">
        {draft && (
          <Step n={1} title={spoken ? "What was said" : "What was recorded"}>
            <div className="card flex items-start gap-3 p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sage text-forest">
                <SourceIcon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[1.05rem] font-semibold" data-testid="story-said">
                  {spoken ? <>&ldquo;{draft.transcript}&rdquo;</> : describe(draft)}
                </p>
                {sourceLabel && <p className="mt-0.5 text-sm text-muted-strong">{sourceLabel}, checked and confirmed</p>}
              </div>
            </div>
          </Step>
        )}

        <Step n={draft ? 2 : 1} title="What changed in stock">
          <ul className="grid gap-3 sm:grid-cols-2">
            {result.changes.map((c) => (
              <li key={c.code} className="card p-5" data-testid={`impact-${c.code}`}>
                <p className="label-caps text-muted-strong">{c.name}</p>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-strong">Before</p>
                    <p className="whitespace-nowrap text-2xl font-bold text-muted-strong">{formatQty(c.before, c.baseUnit)}</p>
                  </div>
                  <ArrowRight className="mb-2 size-6 shrink-0 text-muted" aria-hidden />
                  <div className="text-right">
                    <p className="text-sm text-muted-strong">Now</p>
                    <p className="whitespace-nowrap text-[2rem] font-extrabold leading-none text-forest">
                      <CountTo from={c.before} to={c.after} unit={c.baseUnit} testId={`after-${c.code}`} />
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Step>

        <Step n={draft ? 3 : 2} title="What it means for the business">
          <div className="space-y-3">
            {result.service ? (
              <div className="flex items-center justify-between gap-3 rounded-[1.25rem] bg-sage p-5">
                <span className="font-semibold text-charcoal">Product cost of service {result.service.reference}</span>
                <span className="text-2xl font-extrabold text-forest" data-testid="service-cost">
                  {formatRupees(result.service.costAfter)}
                </span>
              </div>
            ) : result.transactionCost ? (
              <div className="flex items-center justify-between gap-3 rounded-[1.25rem] bg-sage p-5">
                <span className="font-semibold text-charcoal">
                  {result.intent === "RECEIVE" ? "Value of stock received" : result.intent === "WASTE" ? "Value of product lost" : "Product cost of this entry"}
                </span>
                <span className="text-2xl font-extrabold text-forest">{formatRupees(result.transactionCost)}</span>
              </div>
            ) : null}

            {o?.added
              .filter((c) => c.kind === "READINESS")
              .map((c) => (
                <div key={c.id} role="status" className="rounded-[1.25rem] border-2 border-amber-line bg-amber p-5" data-testid={`readiness-changed-${c.id}`}>
                  <p className="label-caps flex items-center gap-2 text-amber-ink">
                    <CalendarClock className="size-4" aria-hidden /> This also changes tomorrow&apos;s plan
                  </p>
                  <p className="mt-1.5 text-lg font-bold text-charcoal">{c.label}</p>
                  <p className="mt-1 text-charcoal">{c.what}</p>
                  <Link href="/plan" className="btn btn-primary mt-3">
                    See tomorrow&apos;s plan <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
              ))}
            {o?.cleared
              .filter((c) => c.kind === "READINESS")
              .map((c) => (
                <div key={c.id} role="status" className="rounded-[1.25rem] border border-sage-strong bg-sage p-5" data-testid={`readiness-cleared-${c.id}`}>
                  <p className="label-caps flex items-center gap-2 text-forest">
                    <CalendarClock className="size-4" aria-hidden /> This also changes tomorrow&apos;s plan
                  </p>
                  <p className="mt-1.5 font-bold text-charcoal">Tomorrow&apos;s planned services look covered again.</p>
                  <Link href="/plan" className="btn btn-quiet -ml-3 mt-1">
                    See tomorrow&apos;s plan
                  </Link>
                </div>
              ))}
            {result.newAlerts.map((a) => (
              <div key={a.code} role="status" className="rounded-[1.25rem] border border-amber-line bg-amber p-5" data-testid={`new-alert-${a.code}`}>
                <p className="label-caps flex items-center gap-2 text-amber-ink">
                  <ShoppingBag className="size-4" aria-hidden /> New: Time to order
                </p>
                <p className="mt-1.5 text-charcoal">{a.message}</p>
                <Link href={`/stock/${a.code}#order`} className="btn btn-quiet -ml-3 mt-1">
                  See how much to order
                </Link>
              </div>
            ))}
            {o?.added.filter((c) => c.kind !== "READINESS").map((c) => (
              <div key={c.id} role="status" className="rounded-[1.25rem] border border-coral-line bg-coral p-5" data-testid={`added-${c.id}`}>
                <p className="label-caps flex items-center gap-2 text-coral-ink">
                  <PackageMinus className="size-4" aria-hidden /> New: {c.label}
                </p>
                <p className="mt-1.5 text-charcoal">
                  {c.name}: {c.headline}. It now shows in Things to do.
                </p>
              </div>
            ))}
            {result.resolvedAlerts.map((a) => (
              <div key={a.code} role="status" className="rounded-[1.25rem] border border-sage-strong bg-sage p-5" data-testid={`resolved-alert-${a.code}`}>
                <p className="label-caps text-forest">Order warning cleared</p>
                <p className="mt-1.5 text-charcoal">{a.message}</p>
              </div>
            ))}
            {o?.cleared.filter((c) => c.kind !== "READINESS").map((c) => (
              <div key={c.id} role="status" className="rounded-[1.25rem] border border-sage-strong bg-sage p-5" data-testid={`cleared-${c.id}`}>
                <p className="label-caps flex items-center gap-2 text-forest">
                  <ClipboardList className="size-4" aria-hidden /> Cleared: {c.label}
                </p>
                <p className="mt-1.5 text-charcoal">{c.name} is now recorded, so its stock and cost are complete.</p>
              </div>
            ))}

            {o && (
              <dl className="grid grid-cols-2 gap-3">
                <div className="card p-4">
                  <dt className="text-sm text-muted-strong">Things to do</dt>
                  <dd className="mt-1 text-xl font-extrabold" data-testid="outlook-todo">
                    {o.thingsToDoBefore === o.thingsToDoAfter ? o.thingsToDoAfter : `${o.thingsToDoBefore} → ${o.thingsToDoAfter}`}
                  </dd>
                </div>
                <div className="card p-4">
                  <dt className="text-sm text-muted-strong">Money that needs a look</dt>
                  <dd className="mt-1 text-xl font-extrabold" data-testid="outlook-money">
                    {moneyChanged ? `${formatRupees(o.moneyBefore)} → ${formatRupees(o.moneyAfter)}` : formatRupees(o.moneyAfter)}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </Step>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Link href="/demo" className="btn btn-primary">
          See updated dashboard
        </Link>
        <Link href="/todo" className="btn btn-secondary">
          Things to do
        </Link>
        <Link href={`/activity/${result.transactionId}`} className="btn btn-secondary">
          View entry
        </Link>
        <Link href="/entry" className="btn btn-secondary">
          Record another
        </Link>
      </div>
    </div>
  );
}

/** Success variant for plan changes: what was booked, cancelled or set, and where to see it. */
export function PlanSuccessView({ result, draft }: { result: PlanCommitResult; draft?: PlanDraft | null }) {
  const n = result.appointments.length;
  const book = result.kind === "BOOK";
  const recipe = result.recipe;
  return (
    <div className="mx-auto max-w-3xl space-y-7" data-testid="success-view">
      <header className="flex items-start gap-3">
        <CircleCheck className="mt-1 size-8 shrink-0 text-forest" aria-hidden />
        <div>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.1rem]" tabIndex={-1} id="saved-title">
            Saved. Your plan is updated.
          </h1>
          <p className="mt-1 text-lg text-muted-strong">
            {recipe
              ? `${recipe.serviceType}${recipe.newServiceType ? " is a new service. It" : ""} now uses ${joinList(recipe.lines.map((l) => `${formatQty(l.after, l.baseUnit)} ${l.productName}`))} per appointment. Stock didn't change.`
              : book
                ? `${n} ${n === 1 ? "appointment" : "appointments"} booked.`
                : `${n === 1 ? "1 appointment" : `${n} appointments`} cancelled. Stock didn't change.`}
            {result.replayed && " This had already been saved, so nothing was added twice."}
          </p>
        </div>
      </header>

      {draft?.transcript && (
        <div className="card flex items-start gap-3 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sage text-forest">
            <Mic className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[1.05rem] font-semibold" data-testid="story-said">
              &ldquo;{draft.transcript}&rdquo;
            </p>
            <p className="mt-0.5 text-sm text-muted-strong">{draft.source === "VOICE" ? "By voice" : "Development simulator (not live speech)"}, checked and confirmed</p>
          </div>
        </div>
      )}

      {recipe && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {recipe.lines.map((l) => (
            <li key={l.productCode} className="card p-5" data-testid={`saved-recipe-${l.productCode}`}>
              <p className="label-caps text-muted-strong">Per {recipe.serviceType} appointment</p>
              <p className="mt-2 text-lg font-bold">
                {l.productName} {formatQty(l.after, l.baseUnit)}
              </p>
              <p className="text-charcoal">{l.before === null ? "Not used before" : l.before === l.after ? "No change" : `Was ${formatQty(l.before, l.baseUnit)}`}</p>
            </li>
          ))}
        </ul>
      )}

      {n > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {result.appointments.map((a) => (
            <li key={a.reference} className="card p-5" data-testid={`saved-appointment-${a.reference}`}>
              <p className="label-caps text-muted-strong">
                {book ? "Booked" : "Cancelled"} · Service {a.reference}
              </p>
              <p className="mt-2 text-lg font-bold">{a.serviceType}</p>
              <p className="text-charcoal">
                {formatBookingDay(a.at)}, <strong>{formatClock(a.at)}</strong>
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Link href="/plan" className="btn btn-primary">
          See the plan <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/entry" className="btn btn-secondary">
          Record another
        </Link>
      </div>
    </div>
  );
}

/** Success variant for an undo: what was undone and each product's balance before and now. */
export function UndoSuccessView({ result, draft }: { result: UndoCommitResult; draft?: UndoDraft | null }) {
  const count = result.changes.length;
  return (
    <div className="mx-auto max-w-3xl space-y-7" data-testid="success-view">
      <header className="flex items-start gap-3">
        <CircleCheck className="mt-1 size-8 shrink-0 text-forest" aria-hidden />
        <div>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-[2.1rem]" tabIndex={-1} id="saved-title">
            Saved. Your stock is updated.
          </h1>
          <p className="mt-1 text-lg text-muted-strong" data-testid="undo-summary">
            Undone: {result.summary}. {count} {count === 1 ? "product" : "products"} updated.
            {result.replayed && " This had already been saved, so nothing was undone twice."}
          </p>
        </div>
      </header>

      {draft?.transcript && (
        <div className="card flex items-start gap-3 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sage text-forest">
            <Mic className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[1.05rem] font-semibold" data-testid="story-said">
              &ldquo;{draft.transcript}&rdquo;
            </p>
            <p className="mt-0.5 text-sm text-muted-strong">{draft.source === "VOICE" ? "By voice" : "Development simulator (not live speech)"}, checked and confirmed</p>
          </div>
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {result.changes.map((c) => (
          <li key={c.code} className="card p-5" data-testid={`impact-${c.code}`}>
            <p className="label-caps text-muted-strong">{c.name}</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-sm text-muted-strong">Before</p>
                <p className="whitespace-nowrap text-2xl font-bold text-muted-strong">{formatQty(c.before, c.baseUnit)}</p>
              </div>
              <ArrowRight className="mb-2 size-6 shrink-0 text-muted" aria-hidden />
              <div className="text-right">
                <p className="text-sm text-muted-strong">Now</p>
                <p className="whitespace-nowrap text-[2rem] font-extrabold leading-none text-forest">
                  <CountTo from={c.before} to={c.after} unit={c.baseUnit} testId={`after-${c.code}`} />
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Link href="/activity" className="btn btn-primary">
          See activity <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href={`/activity/${result.transactionId}`} className="btn btn-secondary">
          View the undo
        </Link>
        <Link href="/entry" className="btn btn-secondary">
          Record another
        </Link>
      </div>
    </div>
  );
}
