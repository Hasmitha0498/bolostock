import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db, DbLike } from "@/lib/db/client";
import { ZERO, dec } from "@/lib/decimal";
import { formatQty } from "@/lib/format";
import { getBalances, lockProducts, notReversed } from "./catalog";
import { LedgerError } from "./commit";
import { DRAFT_TTL_MINUTES } from "./prepare";
import {
  UNDOABLE_TYPES,
  undoDraftInputSchema,
  type DraftIssue,
  type StockChange,
  type UndoCommitResult,
  type UndoDraft,
  type UndoDraftInput,
  type UndoLinePreview,
} from "./types";

/**
 * Undo the last stock update: a REVERSE entry that mirrors every line of the original in the
 * opposite direction. Nothing is ever deleted or edited, and an entry is reversed at most once
 * (the unique index on `reverses_transaction_id` guarantees it under concurrency).
 */

type UndoableType = (typeof UNDOABLE_TYPES)[number];

const VERBS: Record<UndoableType, string> = { RECEIVE: "Received", CONSUME: "Used", WASTE: "Threw away", CORRECT: "Corrected" };

function joinList(items: string[]) {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The newest confirmed receipt, use, waste or correction that has not been undone. */
async function findUndoTarget(db: DbLike, sessionId: string): Promise<string | null> {
  const result = await db.execute(sql`
    SELECT t.id FROM inventory_transactions t
    WHERE t.session_id = ${sessionId}
      AND t.type IN (${sql.join(UNDOABLE_TYPES.map((x) => sql`${x}`), sql`, `)})
      AND ${notReversed(sql`t.id`)}
    ORDER BY t.confirmed_at DESC, t.created_at DESC
    LIMIT 1
  `);
  return (result.rows[0] as { id: string } | undefined)?.id ?? null;
}

type Target = {
  id: string;
  type: s.TransactionType;
  confirmedAt: Date;
  serviceId: string | null;
  reversedBy: string | null;
  lines: Array<typeof s.inventoryLines.$inferSelect & { code: string; name: string; baseUnit: string }>;
};

async function loadTarget(db: DbLike, sessionId: string, id: string): Promise<Target | null> {
  const [t] = await db
    .select()
    .from(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.id, id), eq(s.inventoryTransactions.sessionId, sessionId)))
    .limit(1);
  if (!t) return null;
  const [reversal] = await db
    .select({ id: s.inventoryTransactions.id })
    .from(s.inventoryTransactions)
    .where(eq(s.inventoryTransactions.reversesTransactionId, t.id))
    .limit(1);
  const lines = await db
    .select({ l: s.inventoryLines, code: s.products.code, name: s.products.shortName, baseUnit: s.products.baseUnit })
    .from(s.inventoryLines)
    .innerJoin(s.products, eq(s.products.id, s.inventoryLines.productId))
    .where(eq(s.inventoryLines.transactionId, t.id))
    .orderBy(asc(s.products.sortOrder), asc(s.inventoryLines.id));
  return {
    id: t.id,
    type: t.type,
    confirmedAt: t.confirmedAt,
    serviceId: t.serviceId,
    reversedBy: reversal?.id ?? null,
    lines: lines.map(({ l, code, name, baseUnit }) => ({ ...l, code, name, baseUnit })),
  };
}

/** "Received 1 tin of Bleach powder", in the words of the original entry. */
function summarise(target: Target): string {
  const type = target.type as UndoableType;
  if (type === "CORRECT") {
    return `${VERBS.CORRECT} ${joinList(target.lines.map((l) => `${l.name} (${l.direction === 1 ? "+" : "-"}${formatQty(dec(l.baseQuantity).toString(), l.baseUnit)})`))}`;
  }
  return `${VERBS[type]} ${joinList(target.lines.map((l) => `${formatQty(dec(l.enteredQuantity).toString(), l.enteredUnit)} of ${l.name}`))}`;
}

/** Per product: balance now and after the undo. Errors for any product the undo would take below zero. */
async function previewLines(db: DbLike, sessionId: string, target: Target): Promise<{ lines: UndoLinePreview[]; issues: DraftIssue[] }> {
  const productIds = [...new Set(target.lines.map((l) => l.productId))];
  const balances = await getBalances(db, sessionId, productIds);
  const lines: UndoLinePreview[] = [];
  const issues: DraftIssue[] = [];
  for (const productId of productIds) {
    const own = target.lines.filter((l) => l.productId === productId);
    const p = own[0];
    // The undo moves each line the other way.
    const change = own.reduce((acc, l) => acc.minus(dec(l.baseQuantity).times(l.direction)), ZERO);
    const before = balances.get(productId) ?? ZERO;
    const after = before.plus(change);
    lines.push({
      code: p.code,
      name: p.name,
      baseUnit: p.baseUnit,
      entered: own
        .map((l) =>
          target.type === "CORRECT"
            ? `${l.direction === 1 ? "+" : "-"}${formatQty(dec(l.baseQuantity).toString(), l.baseUnit)}`
            : formatQty(dec(l.enteredQuantity).toString(), l.enteredUnit),
        )
        .join(" + "),
      change: change.toString(),
      before: before.toString(),
      after: after.toString(),
    });
    if (after.lt(0)) {
      issues.push({
        code: "UNDO_NEGATIVE_STOCK",
        severity: "error",
        field: "stock",
        message: `${p.name} has ${formatQty(before.toString(), p.baseUnit)} now. Undoing this would take it below zero, so it can't be undone.`,
      });
    }
  }
  return { lines, issues };
}

function targetIssues(target: Target | null): DraftIssue[] {
  if (!target) return [{ code: "UNDO_TARGET_NOT_FOUND", severity: "error", field: "target", message: "We couldn't find that entry. Nothing was changed." }];
  if (target.type === "REVERSE") return [{ code: "UNDO_NOT_ALLOWED", severity: "error", field: "target", message: "This is already an undo. It can't be undone." }];
  if (!(UNDOABLE_TYPES as readonly string[]).includes(target.type)) {
    return [{ code: "UNDO_NOT_ALLOWED", severity: "error", field: "target", message: "Opening stock can't be undone." }];
  }
  if (target.reversedBy) return [{ code: "UNDO_ALREADY_DONE", severity: "error", field: "target", message: "This entry has already been undone. Nothing was changed." }];
  return [];
}

/**
 * Step 1 of 2: pick the entry to undo and store a draft for review. Stock is never changed here.
 * Returns null when there is nothing to undo (no draft is created).
 */
export async function prepareUndoDraft(db: Db, sessionId: string, rawInput: unknown, now = new Date()): Promise<UndoDraft | null> {
  const parsed = undoDraftInputSchema.omit({ targetTransactionId: true }).parse(rawInput);
  const targetId = await findUndoTarget(db, sessionId);
  if (!targetId) return null;
  const target = (await loadTarget(db, sessionId, targetId))!;
  const { lines, issues } = await previewLines(db, sessionId, target);
  const input: UndoDraftInput = { ...parsed, targetTransactionId: target.id };
  const expiresAt = new Date(now.getTime() + DRAFT_TTL_MINUTES * 60_000);

  await db
    .delete(s.demoDrafts)
    .where(and(eq(s.demoDrafts.sessionId, sessionId), lt(s.demoDrafts.expiresAt, new Date(now.getTime() - 24 * 3_600_000))));

  const draft: UndoDraft = {
    draftId: randomUUID(),
    kind: "UNDO",
    status: issues.some((i) => i.severity === "error") ? "NEEDS_CLARIFICATION" : "READY",
    source: input.source,
    transcript: input.transcript ?? null,
    target: { transactionId: target.id, type: target.type as UndoableType, confirmedAt: target.confirmedAt.toISOString(), summary: summarise(target) },
    lines,
    issues,
    expiresAt: expiresAt.toISOString(),
  };
  await db.insert(s.demoDrafts).values({ id: draft.draftId, sessionId, proposal: input, validated: draft, status: draft.status, expiresAt, createdAt: now });
  return draft;
}

/**
 * Step 2 of 2: confirm an undo.
 *
 * - One database transaction with the session row locked, so balances can't change underneath.
 * - Reverses exactly the entry that was reviewed, after re-checking it is not an undo itself,
 *   has not been undone, and that no balance would go below zero.
 * - Idempotent: a confirmed draft returns its stored result. A second undo of the same entry is refused.
 */
export async function commitReversal(db: Db, sessionId: string, draftId: string, now = new Date()): Promise<UndoCommitResult> {
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
  }
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR UPDATE`);
      const [draft] = await tx
        .select()
        .from(s.demoDrafts)
        .where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId)))
        .for("update");
      if (!draft) throw new LedgerError("DRAFT_NOT_FOUND", "We couldn't find this entry. Nothing was saved.", 404);
      if (draft.status === "COMMITTED" && draft.result) return { ...(draft.result as UndoCommitResult), replayed: true };
      if (draft.status === "CANCELLED") throw new LedgerError("DRAFT_CANCELLED", "This entry was cancelled. Nothing was saved.", 409);
      if (draft.expiresAt.getTime() < now.getTime()) {
        throw new LedgerError("DRAFT_EXPIRED", "This entry is too old to save. Nothing was saved. Please make the entry again.", 410);
      }

      const input = undoDraftInputSchema.parse(draft.proposal);
      const target = await loadTarget(tx, sessionId, input.targetTransactionId);
      const refused = targetIssues(target);
      if (refused.length) {
        const code = refused[0].code === "UNDO_ALREADY_DONE" ? "ALREADY_UNDONE" : "DRAFT_NOT_READY";
        throw new LedgerError(code, refused[0].message, 409, { issues: refused });
      }
      await lockProducts(tx, sessionId, target!.lines.map((l) => l.productId));
      const { lines, issues } = await previewLines(tx, sessionId, target!);
      if (issues.length) {
        throw new LedgerError("DRAFT_NOT_READY", "Some details need checking before this can be saved. Nothing was saved.", 409, { issues });
      }

      const [created] = await tx
        .insert(s.inventoryTransactions)
        .values({
          sessionId,
          type: "REVERSE",
          serviceId: target!.serviceId,
          source: input.source,
          transcript: input.transcript ?? null,
          reversesTransactionId: target!.id,
          draftId: draft.id,
          confirmedAt: now,
          createdAt: now,
        })
        .returning({ id: s.inventoryTransactions.id });

      await tx.insert(s.inventoryLines).values(
        target!.lines.map((l) => ({
          transactionId: created.id,
          sessionId,
          productId: l.productId,
          enteredQuantity: l.enteredQuantity,
          enteredUnit: l.enteredUnit,
          baseQuantity: l.baseQuantity,
          direction: -l.direction,
          unitCostSnapshot: l.unitCostSnapshot,
          wasteReason: l.wasteReason,
        })),
      );

      const changes: StockChange[] = lines.map((l) => ({ code: l.code, name: l.name, baseUnit: l.baseUnit, before: l.before, after: l.after, change: l.change }));
      const result: UndoCommitResult = {
        kind: "UNDO",
        transactionId: created.id,
        reversedTransactionId: target!.id,
        committedAt: now.toISOString(),
        replayed: false,
        summary: summarise(target!),
        changes,
      };
      await tx.update(s.demoDrafts).set({ status: "COMMITTED", transactionId: created.id, result }).where(eq(s.demoDrafts.id, draft.id));
      return result;
    });
  } catch (error) {
    // Defence in depth: the database refused a second reversal of the same entry.
    if (isUniqueViolation(error)) {
      const [draft] = await db.select({ result: s.demoDrafts.result }).from(s.demoDrafts).where(eq(s.demoDrafts.id, draftId)).limit(1);
      if (draft?.result) return { ...(draft.result as UndoCommitResult), replayed: true };
      throw new LedgerError("ALREADY_UNDONE", "This entry has already been undone. Nothing was changed.", 409);
    }
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  let e: unknown = error;
  for (let i = 0; i < 3 && e; i++) {
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "23505") return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}
