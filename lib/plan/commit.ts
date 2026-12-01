import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { LedgerError } from "@/lib/ledger/commit";
import { bookingConflicts, recipeEstimates } from "./prepare";
import { planDraftInputSchema, type PlanCommitResult, type PlanDraft, type RecipeAudit } from "./types";

/** Next free numeric booking reference in this session, as the Plan screen's + button uses. */
export async function nextServiceReference(tx: Pick<Db, "select">, sessionId: string): Promise<number> {
  const refs = await tx.select({ reference: s.services.reference }).from(s.services).where(eq(s.services.sessionId, sessionId));
  return Math.max(0, ...refs.map((r) => Number(r.reference)).filter(Number.isFinite)) + 1;
}

/**
 * Step 2 of 2 for a plan-change draft (book, cancel or set a recipe). Stock is never touched.
 *
 * - Idempotent: a confirmed draft returns its stored result, so a double tap or a retry applies it once.
 * - Books exactly the times that were reviewed (stored in the draft), never re-reading "tomorrow".
 * - Safe under concurrency: the session row is locked, then duplicates and the target booking are re-checked.
 * - Every change is recorded in `plan_changes` in the same transaction.
 */
export async function commitPlanDraft(db: Db, sessionId: string, draftId: string, now = new Date()): Promise<PlanCommitResult> {
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR UPDATE`);
    const [draft] = await tx
      .select()
      .from(s.demoDrafts)
      .where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId)))
      .for("update");
    if (!draft) throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
    if (draft.status === "COMMITTED" && draft.result) return { ...(draft.result as PlanCommitResult), replayed: true };
    if (draft.status === "CANCELLED") throw new LedgerError("DRAFT_CANCELLED", "This entry was cancelled. Nothing was saved.", 409);
    if (draft.expiresAt.getTime() < now.getTime()) {
      throw new LedgerError("DRAFT_EXPIRED", "This entry is too old to save. Nothing was saved. Please make the entry again.", 410);
    }

    const input = planDraftInputSchema.parse(draft.proposal);
    const reviewed = draft.validated as PlanDraft;
    const notReady = (issues: PlanDraft["issues"]) =>
      new LedgerError("DRAFT_NOT_READY", "Some details need checking before this can be saved. Nothing was saved.", 409, { issues });
    const empty = input.kind === "SET_RECIPE" ? !reviewed.recipe?.lines.length : reviewed.appointments.length === 0;
    if (reviewed.status !== "READY" || empty) throw notReady(reviewed.issues);

    // The simulator stands in for speech, so its changes are recorded as voice changes.
    const audit = { sessionId, source: "VOICE", transcript: input.transcript ?? null, draftId: draft.id, createdAt: now };
    const appointments: PlanCommitResult["appointments"] = [];
    let recipe: PlanCommitResult["recipe"];

    if (input.kind === "SET_RECIPE") {
      // Saves exactly the reviewed amounts. "Before" is read now, under the lock, so the audit is
      // right even if the Plan screen changed an estimate after the review. The ledger is never read or written.
      const r = reviewed.recipe!;
      const current = await recipeEstimates(tx, sessionId, r.serviceType);
      const codes = r.lines.map((l) => l.product!.code);
      const products = await tx
        .select({ id: s.products.id, code: s.products.code, active: s.products.active })
        .from(s.products)
        .where(and(eq(s.products.sessionId, sessionId), inArray(s.products.code, codes)));
      const lines: NonNullable<PlanCommitResult["recipe"]>["lines"] = [];
      for (const l of r.lines) {
        const product = products.find((p) => p.code === l.product!.code);
        if (!product?.active) {
          throw notReady([{ code: "PRODUCT_INACTIVE", severity: "error", field: "product", lineIndex: l.index, message: `${l.product!.shortName} is no longer tracked. Nothing was changed.` }]);
        }
        const before = current.find((c) => c.code === l.product!.code);
        await tx
          .insert(s.serviceMaterialRequirements)
          .values({ sessionId, serviceType: r.serviceType, productId: product.id, quantity: l.quantity!, updatedAt: now })
          .onConflictDoUpdate({
            target: [s.serviceMaterialRequirements.sessionId, s.serviceMaterialRequirements.serviceType, s.serviceMaterialRequirements.productId],
            set: { quantity: l.quantity!, updatedAt: now },
          });
        lines.push({
          productCode: l.product!.code,
          productName: l.product!.shortName,
          baseUnit: l.product!.baseUnit,
          before: before ? String(Number(before.quantity)) : null,
          after: String(Number(l.quantity)),
        });
      }
      const snapshot = (pick: "before" | "after"): RecipeAudit => ({
        serviceType: r.serviceType,
        products: lines.map((l) => ({ productCode: l.productCode, productName: l.productName, baseUnit: l.baseUnit, quantity: l[pick] })),
      });
      await tx.insert(s.planChanges).values({
        ...audit,
        kind: "RECIPE",
        serviceType: r.serviceType,
        before: current.length ? snapshot("before") : null,
        after: snapshot("after"),
      });
      recipe = { serviceType: r.serviceType, newServiceType: current.length === 0, lines };
    } else if (input.kind === "BOOK") {
      const conflicts = (await bookingConflicts(tx, sessionId, reviewed.appointments)).filter((i) => i.severity === "error");
      if (conflicts.length) throw notReady(conflicts);
      let next = await nextServiceReference(tx, sessionId);
      for (const a of reviewed.appointments) {
        const reference = String(next++);
        const [created] = await tx
          .insert(s.services)
          .values({ sessionId, reference, serviceType: a.serviceType, status: "BOOKED", scheduledAt: new Date(a.at!) })
          .returning({ id: s.services.id });
        await tx.insert(s.planChanges).values({
          ...audit,
          kind: "BOOK",
          serviceId: created.id,
          serviceType: a.serviceType,
          before: null,
          after: { reference, serviceType: a.serviceType, scheduledAt: a.at, status: "BOOKED" },
        });
        appointments.push({ reference, serviceType: a.serviceType, at: a.at! });
      }
    } else {
      const target = reviewed.appointments[0];
      const [service] = await tx
        .select()
        .from(s.services)
        .where(and(eq(s.services.sessionId, sessionId), eq(s.services.reference, target.reference ?? ""), eq(s.services.status, "BOOKED")))
        .limit(1);
      if (!service || reviewed.appointments.length !== 1) {
        throw notReady([{ code: "CANCEL_NO_MATCH", severity: "error", field: "cancel", message: `Service ${target.reference} is no longer booked. Nothing was changed.` }]);
      }
      await tx.update(s.services).set({ status: "CANCELLED" }).where(eq(s.services.id, service.id));
      const scheduledAt = service.scheduledAt?.toISOString() ?? null;
      await tx.insert(s.planChanges).values({
        ...audit,
        kind: "CANCEL",
        serviceId: service.id,
        serviceType: service.serviceType,
        before: { reference: service.reference, serviceType: service.serviceType, scheduledAt, status: "BOOKED" },
        after: { reference: service.reference, serviceType: service.serviceType, scheduledAt, status: "CANCELLED" },
      });
      appointments.push({ reference: service.reference, serviceType: service.serviceType ?? "Service", at: scheduledAt ?? target.at ?? now.toISOString() });
    }

    const result: PlanCommitResult = { kind: input.kind, committedAt: now.toISOString(), replayed: false, appointments, ...(recipe ? { recipe } : {}) };
    await tx.update(s.demoDrafts).set({ status: "COMMITTED", result }).where(eq(s.demoDrafts.id, draft.id));
    return result;
  });
}
