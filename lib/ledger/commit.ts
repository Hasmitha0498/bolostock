import "server-only";
import { and, eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { ZERO, money, toDb } from "@/lib/decimal";
import { formatNumber, unitLabel } from "@/lib/format";
import type { ReplenishmentInfo } from "@/lib/analytics/replenishment";
import { computeInsights, moneyToLookAt } from "@/lib/analytics/insights";
import { getBalances, getServiceCost, getTransactionValue, loadCatalog } from "./catalog";
import { draftInputSchema, type AlertChange, type CommitResult, type DraftIssue } from "./types";
import { validateInput } from "./prepare";

export class LedgerError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: { issues?: DraftIssue[] },
  ) {
    super(message);
  }
}

const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9_.:-]{8,100}$/;

function alertFor(r: ReplenishmentInfo): AlertChange {
  const left = `${formatNumber(r.balance.toString())} ${unitLabel(r.baseUnit, r.balance.toString())}`;
  const point = `${formatNumber(r.reorderPoint.toDecimalPlaces(1).toString())} ${unitLabel(r.baseUnit)}`;
  return {
    code: r.code,
    name: r.shortName,
    kind: "ORDER_SOON",
    message:
      r.rule === "USAGE"
        ? `${r.shortName} has ${left} left, below its order level of ${point}.`
        : `${r.shortName} has ${left} left, below its minimum of ${point}.`,
  };
}

/**
 * Step 2 of 2: commit a confirmed draft.
 *
 * - Idempotent: the same idempotency key (or the same draft) never writes twice.
 * - Atomic: every line of a multi-product entry is saved together or not at all.
 * - Safe under concurrency: product rows are locked and stock is re-checked
 *   inside the same database transaction before anything is written.
 */
export async function commitDraft(
  db: Db,
  sessionId: string,
  draftId: string,
  idempotencyKey: string,
  now = new Date(),
): Promise<CommitResult> {
  if (!IDEMPOTENCY_PATTERN.test(idempotencyKey)) {
    throw new LedgerError("INVALID_IDEMPOTENCY_KEY", "This save request is missing a valid request key.", 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
  }

  try {
    return await db.transaction(async (tx) => {
      // Waits for a running "Reset demo" on this session to finish.
      await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR SHARE`);

      const replay = await findReplay(tx as unknown as Db, sessionId, idempotencyKey);
      if (replay) return replay;

      const [draft] = await tx
        .select()
        .from(s.demoDrafts)
        .where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId)))
        .for("update");
      if (!draft) throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
      if (draft.status === "COMMITTED" && draft.result) return { ...(draft.result as CommitResult), replayed: true };
      if (draft.status === "CANCELLED") throw new LedgerError("DRAFT_CANCELLED", "This entry was cancelled. Nothing was saved.", 409);
      if (draft.expiresAt.getTime() < now.getTime()) {
        throw new LedgerError("DRAFT_EXPIRED", "This entry is too old to save. Nothing was saved. Please make the entry again.", 410);
      }

      const input = draftInputSchema.parse(draft.proposal);
      const { preview, write } = await validateInput(tx, sessionId, input, { lock: true });
      if (preview.status !== "READY" || write.lines.length === 0) {
        throw new LedgerError("DRAFT_NOT_READY", "Some details need checking before this can be saved. Nothing was saved.", 409, {
          issues: preview.issues,
        });
      }

      const catalog = await loadCatalog(tx, sessionId);
      const productIds = [...new Set(write.lines.map((l) => l.productId))];
      const balancesBefore = await getBalances(tx, sessionId);
      const insightsBefore = await computeInsights(tx, sessionId, now);
      const alertsBefore = insightsBefore.replenishment;
      const serviceCostBefore = write.serviceId ? await getServiceCost(tx, sessionId, write.serviceId) : null;
      const targetValueBefore = write.correctsTransactionId ? await getTransactionValue(tx, sessionId, write.correctsTransactionId) : null;

      const [created] = await tx
        .insert(s.inventoryTransactions)
        .values({
          sessionId,
          type: input.intent,
          actorId: write.actorId,
          serviceId: write.serviceId,
          source: input.source,
          editedOnReview: Boolean(input.edited),
          transcript: input.transcript ?? null,
          idempotencyKey,
          correctsTransactionId: write.correctsTransactionId,
          draftId: draft.id,
          confirmedAt: now,
          createdAt: now,
        })
        .returning({ id: s.inventoryTransactions.id });

      await tx.insert(s.inventoryLines).values(
        write.lines.map((l) => ({
          transactionId: created.id,
          sessionId,
          productId: l.productId,
          enteredQuantity: l.enteredQuantity,
          enteredUnit: l.enteredUnit,
          baseQuantity: toDb(l.baseQuantity),
          direction: l.direction,
          unitCostSnapshot: l.unitCost,
          wasteReason: l.wasteReason,
          correctsLineId: l.correctsLineId,
        })),
      );

      const balancesAfter = await getBalances(tx, sessionId);
      const insightsAfter = await computeInsights(tx, sessionId, now);
      const alertsAfter = insightsAfter.replenishment;
      const cardIdsBefore = new Set(insightsBefore.cards.map((c) => c.id));
      const cardIdsAfter = new Set(insightsAfter.cards.map((c) => c.id));
      const cardRef = (c: (typeof insightsAfter.cards)[number]) => ({ id: c.id, kind: c.kind, label: c.label, name: c.productName, headline: c.headline, what: c.what });
      const beforeSet = new Set(alertsBefore.filter((a) => a.orderSoon).map((a) => a.code));
      const afterSet = new Set(alertsAfter.filter((a) => a.orderSoon).map((a) => a.code));

      let transactionCost: string | null = preview.totalCost;
      if (write.correctsTransactionId && targetValueBefore) {
        transactionCost = (await getTransactionValue(tx, sessionId, write.correctsTransactionId)).toString();
      }

      const result: CommitResult = {
        transactionId: created.id,
        committedAt: now.toISOString(),
        replayed: false,
        intent: input.intent,
        changes: productIds.map((id) => {
          const p = catalog.find((x) => x.id === id)!;
          const before = balancesBefore.get(id) ?? ZERO;
          const after = balancesAfter.get(id) ?? ZERO;
          return {
            code: p.code,
            name: p.shortName,
            baseUnit: p.baseUnit,
            before: before.toString(),
            after: after.toString(),
            change: after.minus(before).toString(),
          };
        }),
        transactionCost,
        service:
          write.serviceId && serviceCostBefore !== null
            ? {
                reference: (await tx.select({ r: s.services.reference }).from(s.services).where(eq(s.services.id, write.serviceId)))[0].r,
                costBefore: money(serviceCostBefore).toString(),
                costAfter: money(await getServiceCost(tx, sessionId, write.serviceId)).toString(),
              }
            : null,
        outlook: {
          thingsToDoBefore: insightsBefore.cards.length,
          thingsToDoAfter: insightsAfter.cards.length,
          moneyBefore: moneyToLookAt(insightsBefore.cards).total.toString(),
          moneyAfter: moneyToLookAt(insightsAfter.cards).total.toString(),
          // Order alerts are reported separately (newAlerts / resolvedAlerts).
          added: insightsAfter.cards.filter((c) => c.kind !== "ORDER_SOON" && !cardIdsBefore.has(c.id)).map(cardRef),
          cleared: insightsBefore.cards.filter((c) => c.kind !== "ORDER_SOON" && !cardIdsAfter.has(c.id)).map(cardRef),
        },
        newAlerts: alertsAfter.filter((a) => a.orderSoon && !beforeSet.has(a.code)).map(alertFor),
        resolvedAlerts: alertsBefore
          .filter((a) => a.orderSoon && !afterSet.has(a.code))
          .map((a) => {
            const after = alertsAfter.find((x) => x.code === a.code)!;
            return {
              code: a.code,
              name: a.shortName,
              kind: "ORDER_SOON" as const,
              message: `${a.shortName} now has ${formatNumber(after.balance.toString())} ${unitLabel(a.baseUnit, after.balance.toString())}, above its order level of ${formatNumber(after.reorderPoint.toDecimalPlaces(1).toString())} ${unitLabel(a.baseUnit)}.`,
            };
          }),
      };

      await tx
        .update(s.demoDrafts)
        .set({ status: "COMMITTED", transactionId: created.id, result })
        .where(eq(s.demoDrafts.id, draft.id));
      return result;
    });
  } catch (error) {
    // Two requests raced with the same key: the database rejected the second write. Return the first.
    if (isUniqueViolation(error)) {
      const replay = await findReplay(db, sessionId, idempotencyKey);
      if (replay) return replay;
    }
    throw error;
  }
}

async function findReplay(db: Db, sessionId: string, idempotencyKey: string): Promise<CommitResult | null> {
  const [existing] = await db
    .select({ id: s.inventoryTransactions.id, draftId: s.inventoryTransactions.draftId })
    .from(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.sessionId, sessionId), eq(s.inventoryTransactions.idempotencyKey, idempotencyKey)))
    .limit(1);
  if (!existing?.draftId) return null;
  const [draft] = await db.select({ result: s.demoDrafts.result }).from(s.demoDrafts).where(eq(s.demoDrafts.id, existing.draftId)).limit(1);
  if (!draft?.result) return null;
  return { ...(draft.result as CommitResult), replayed: true };
}

function isUniqueViolation(error: unknown): boolean {
  let e: unknown = error;
  for (let i = 0; i < 3 && e; i++) {
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "23505") return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}
