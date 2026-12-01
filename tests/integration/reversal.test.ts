/**
 * Undo the last stock update: draft -> review -> confirm. An undo adds a REVERSE entry that
 * mirrors the original; nothing is deleted or edited, an entry is undone at most once, stock
 * can't go below zero, and an undone entry stops counting as usage, cost or waste.
 */
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { answerQuestion } from "@/lib/analytics/questions";
import { getTransactionDetail, listActivity } from "@/lib/analytics/views";
import { clearSessionData } from "@/lib/demo/seed";
import { handleInterpretation } from "@/lib/integrations/voice";
import { getServiceCost, loadServices } from "@/lib/ledger/catalog";
import { commitDraft, LedgerError } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { commitReversal, prepareUndoDraft } from "@/lib/ledger/reverse";
import type { UndoDraft } from "@/lib/ledger/types";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const fx = (id: string) => ({ ...VOICE_FIXTURES.find((f) => f.id === id)!.interpretation, requestId: `req-${id}` });
const undoInput = { kind: "UNDO", source: "SIMULATOR", transcript: "Undo the last stock update." };

/** Saves a golden voice fixture as a confirmed stock entry and returns its transaction id. */
async function save(sessionId: string, id: string, now?: Date): Promise<string> {
  const r = await handleInterpretation(db(), sessionId, fx(id), "SIMULATOR");
  if (r.kind !== "DRAFT") throw new Error(`expected a draft for ${id}`);
  return (await commitDraft(db(), sessionId, r.draft.draftId, key(), now)).transactionId;
}

async function undoDraft(sessionId: string): Promise<UndoDraft> {
  const r = await handleInterpretation(db(), sessionId, fx("undo-last"), "SIMULATOR");
  if (r.kind !== "DRAFT") throw new Error("expected an undo draft");
  return r.draft as UndoDraft;
}

async function reversals(sessionId: string) {
  return db()
    .select()
    .from(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.sessionId, sessionId), eq(s.inventoryTransactions.type, "REVERSE")));
}

async function ledgerRows(sessionId: string) {
  const transactions = await db().select().from(s.inventoryTransactions).where(eq(s.inventoryTransactions.sessionId, sessionId));
  const lines = await db().select().from(s.inventoryLines).where(eq(s.inventoryLines.sessionId, sessionId));
  return { transactions, lines };
}

async function serviceCost(sessionId: string, reference: string) {
  const svc = (await loadServices(db(), sessionId)).find((x) => x.reference === reference)!;
  return (await getServiceCost(db(), sessionId, svc.id)).toString();
}

async function errorOf(p: Promise<unknown>): Promise<LedgerError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof LedgerError) return e;
    throw e;
  }
  throw new Error("expected a LedgerError");
}

describe("undo the last stock update", () => {
  it("previews a receipt undo (bleach 580 g -> 80 g), changes nothing until confirm, then restores the balance", async () => {
    const { session } = await newSession();
    await save(session.id, "consume-bleach-218");
    const receipt = await save(session.id, "receive-bleach-tin");
    expect(await balance(session.id, "p_bleach")).toBe("580");
    const before = await ledgerRows(session.id);

    const draft = await undoDraft(session.id);
    expect(draft).toMatchObject({ kind: "UNDO", status: "READY", issues: [], target: { transactionId: receipt, type: "RECEIVE", summary: "Received 1 tin of Bleach powder" } });
    expect(draft.lines).toEqual([{ code: "p_bleach", name: "Bleach powder", baseUnit: "g", entered: "1 tin", change: "-500", before: "580", after: "80" }]);
    expect(await balance(session.id, "p_bleach")).toBe("580");

    const result = await commitReversal(db(), session.id, draft.draftId);
    expect(result).toMatchObject({ kind: "UNDO", reversedTransactionId: receipt, replayed: false, summary: "Received 1 tin of Bleach powder" });
    expect(result.changes).toEqual([{ code: "p_bleach", name: "Bleach powder", baseUnit: "g", before: "580", after: "80", change: "-500" }]);
    expect(await balance(session.id, "p_bleach")).toBe("80");

    // One REVERSE entry mirroring the receipt: same quantities and cost, opposite direction.
    const [rev] = await reversals(session.id);
    expect(rev).toMatchObject({ id: result.transactionId, reversesTransactionId: receipt, correctsTransactionId: null, source: "SIMULATOR", transcript: "Undo the last stock update." });
    const original = before.lines.filter((l) => l.transactionId === receipt);
    const mirrored = (await ledgerRows(session.id)).lines.filter((l) => l.transactionId === rev.id);
    expect(mirrored.map((l) => [l.productId, l.enteredQuantity, l.enteredUnit, l.baseQuantity, l.direction, l.unitCostSnapshot, l.correctsLineId])).toEqual(
      original.map((l) => [l.productId, l.enteredQuantity, l.enteredUnit, l.baseQuantity, -l.direction, l.unitCostSnapshot, null]),
    );

    // Nothing was deleted or edited: every earlier row is still there, unchanged.
    const after = await ledgerRows(session.id);
    for (const t of before.transactions) expect(after.transactions.find((x) => x.id === t.id)).toEqual(t);
    for (const l of before.lines) expect(after.lines.find((x) => x.id === l.id)).toEqual(l);
    expect(after.transactions).toHaveLength(before.transactions.length + 1);

    // Activity shows both, linked to each other.
    const [undo, receiptItem] = await listActivity(db(), session.id, { limit: 2 });
    expect(undo).toMatchObject({ id: rev.id, type: "REVERSE", title: "Undo of New stock received", verb: "Undone", reversesTransactionId: receipt });
    expect(receiptItem).toMatchObject({ id: receipt, reversedById: rev.id });
    expect((await getTransactionDetail(db(), session.id, receipt))?.undoLink?.id).toBe(rev.id);
    expect((await getTransactionDetail(db(), session.id, rev.id))?.undoLink?.id).toBe(receipt);
    expect((await getTransactionDetail(db(), session.id, receipt))?.effectiveLines.every((l) => !l.canCorrect)).toBe(true);
  });

  it("skips an entry that was already undone, and never undoes an undo", async () => {
    const { session } = await newSession();
    const usage = await save(session.id, "consume-bleach-218");
    await save(session.id, "receive-bleach-tin");
    await commitReversal(db(), session.id, (await undoDraft(session.id)).draftId);
    expect(await balance(session.id, "p_bleach")).toBe("80");

    const next = await undoDraft(session.id);
    expect(next.target).toMatchObject({ transactionId: usage, type: "CONSUME", summary: "Used 40 g of Bleach powder" });
    expect(next.lines[0]).toMatchObject({ before: "80", after: "120" });
    await commitReversal(db(), session.id, next.draftId);
    expect(await balance(session.id, "p_bleach")).toBe("120");
    expect(await reversals(session.id)).toHaveLength(2);
  });

  it("says there is nothing to undo and creates nothing", async () => {
    const { session } = await newSession();
    await clearSessionData(db(), session.id);
    const r = await handleInterpretation(db(), session.id, fx("undo-last"), "SIMULATOR");
    expect(r.kind).toBe("UNSUPPORTED");
    expect(r.kind === "UNSUPPORTED" && r.message).toBe("There's nothing to undo. Nothing was changed.");
    expect(r.kind === "UNSUPPORTED" && r.answer.title).toBe("Nothing to undo");
    expect(await prepareUndoDraft(db(), session.id, undoInput)).toBeNull();
    expect(await db().select().from(s.demoDrafts).where(eq(s.demoDrafts.sessionId, session.id))).toEqual([]);
  });

  it("refuses an undo that would take stock below zero, naming the product and its balance", async () => {
    const { session } = await newSession();
    const now = new Date();
    await save(session.id, "receive-bleach-tin", now);
    // 450 g used afterwards, recorded with an earlier time so the receipt is still the last entry.
    const used = await prepareDraft(db(), session.id, {
      intent: "CONSUME",
      source: "SIMULATOR",
      serviceReference: "218",
      lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 450, unit: "g" }],
    });
    await commitDraft(db(), session.id, used.draftId, key(), new Date(now.getTime() - 60_000));
    expect(await balance(session.id, "p_bleach")).toBe("170");

    const draft = await undoDraft(session.id);
    expect(draft.target.type).toBe("RECEIVE");
    expect(draft.status).toBe("NEEDS_CLARIFICATION");
    expect(draft.issues).toEqual([
      { code: "UNDO_NEGATIVE_STOCK", severity: "error", field: "stock", message: "Bleach powder has 170 g now. Undoing this would take it below zero, so it can't be undone." },
    ]);
    expect((await errorOf(commitReversal(db(), session.id, draft.draftId))).code).toBe("DRAFT_NOT_READY");
    expect(await balance(session.id, "p_bleach")).toBe("170");
    expect(await reversals(session.id)).toHaveLength(0);
  });

  it("re-checks stock at confirm: usage saved after the review blocks the undo", async () => {
    const { session } = await newSession();
    await save(session.id, "receive-bleach-tin");
    const draft = await undoDraft(session.id);
    expect(draft.status).toBe("READY");
    const used = await prepareDraft(db(), session.id, {
      intent: "CONSUME",
      source: "SIMULATOR",
      serviceReference: "218",
      lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 450, unit: "g" }],
    });
    await commitDraft(db(), session.id, used.draftId, key());
    const err = await errorOf(commitReversal(db(), session.id, draft.draftId));
    expect(err.code).toBe("DRAFT_NOT_READY");
    expect(err.details?.issues?.[0].message).toContain("Bleach powder has 170 g now.");
    expect(await reversals(session.id)).toHaveLength(0);
  });

  it("applies a double confirm once, one after the other and in parallel", async () => {
    const { session } = await newSession();
    await save(session.id, "receive-bleach-tin");
    expect(await balance(session.id, "p_bleach")).toBe("620");

    const first = await undoDraft(session.id);
    const a = await commitReversal(db(), session.id, first.draftId);
    const b = await commitReversal(db(), session.id, first.draftId);
    expect(b).toEqual({ ...a, replayed: true });
    expect(await reversals(session.id)).toHaveLength(1);
    expect(await balance(session.id, "p_bleach")).toBe("120");

    await save(session.id, "receive-bleach-tin");
    const second = await undoDraft(session.id);
    const results = await Promise.all([1, 2, 3].map(() => commitReversal(db(), session.id, second.draftId)));
    expect(new Set(results.map((r) => r.transactionId)).size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await reversals(session.id)).toHaveLength(2);
    expect(await balance(session.id, "p_bleach")).toBe("120");
  });

  it("refuses a second undo draft for an entry that is already undone", async () => {
    const { session } = await newSession();
    await save(session.id, "receive-bleach-tin");
    const one = await undoDraft(session.id);
    const two = await undoDraft(session.id);
    expect(two.target.transactionId).toBe(one.target.transactionId);
    await commitReversal(db(), session.id, one.draftId);
    const err = await errorOf(commitReversal(db(), session.id, two.draftId));
    expect(err).toMatchObject({ code: "ALREADY_UNDONE", status: 409 });
    expect(await reversals(session.id)).toHaveLength(1);
    expect(await balance(session.id, "p_bleach")).toBe("120");
  });
});

describe("an undone entry no longer counts", () => {
  it("drops an undone usage from service cost, usage cost and the repeat-use warning", async () => {
    const { session } = await newSession();
    const usageToday = async () => (await answerQuestion(db(), session.id, { kind: "USAGE_COST", productId: null, period: "TODAY", serviceType: null, count: null })).evidence;
    const costBefore = await serviceCost(session.id, "218");
    const evidenceBefore = await usageToday();

    const usage = await save(session.id, "consume-bleach-218");
    expect(Number(await serviceCost(session.id, "218"))).toBe(Number(costBefore) + 112);
    expect((await usageToday()).map((e) => e.label)).toContain("Bleach powder");

    await commitReversal(db(), session.id, (await undoDraft(session.id)).draftId);
    expect(await serviceCost(session.id, "218")).toBe(costBefore);
    expect(await usageToday()).toEqual(evidenceBefore);

    const again = await prepareDraft(db(), session.id, {
      intent: "CONSUME",
      source: "SIMULATOR",
      serviceReference: "218",
      lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 40, unit: "g" }],
    });
    expect(again.issues.map((i) => i.code)).not.toContain("SERVICE_ALREADY_USED");
    expect(again.service).toMatchObject({ currentCost: costBefore });

    // An undone entry can't be corrected.
    const fix = await prepareDraft(db(), session.id, {
      intent: "CORRECT",
      source: "SIMULATOR",
      lines: [],
      correction: { targetTransactionId: usage, productId: "p_bleach", newQuantity: 30, unit: "g" },
    });
    expect(fix.issues.map((i) => i.code)).toContain("CORRECTION_NOT_ALLOWED");
  });

  it("undoes a correction, and Reset demo still clears the session", async () => {
    const { session } = await newSession();
    await save(session.id, "consume-bleach-218");
    const fix = await prepareDraft(db(), session.id, {
      intent: "CORRECT",
      source: "SIMULATOR",
      lines: [],
      correction: { targetReference: "218", productId: "p_bleach", newQuantity: 30, unit: "g" },
    });
    expect(fix.status).toBe("READY");
    await commitDraft(db(), session.id, fix.draftId, key());
    expect(await balance(session.id, "p_bleach")).toBe("90");
    expect(await serviceCost(session.id, "218")).toBe("84");

    const draft = await undoDraft(session.id);
    expect(draft.target).toMatchObject({ type: "CORRECT", summary: "Corrected Bleach powder (+10 g)" });
    await commitReversal(db(), session.id, draft.draftId);
    expect(await balance(session.id, "p_bleach")).toBe("80");
    expect(await serviceCost(session.id, "218")).toBe("112");

    await clearSessionData(db(), session.id);
    expect((await ledgerRows(session.id)).transactions).toEqual([]);
  });
});
