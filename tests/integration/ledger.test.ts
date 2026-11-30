import { afterAll, describe, expect, it } from "vitest";
import { commitDraft, LedgerError } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { computeReplenishment } from "@/lib/analytics/replenishment";
import { getServiceCost, loadServices } from "@/lib/ledger/catalog";
import { resetSession } from "@/lib/demo/session";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const consume = {
  intent: "CONSUME" as const,
  source: "SIMULATOR" as const,
  transcript: "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218.",
  actorName: "Priya",
  serviceReference: "218",
  lines: [
    { spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 40, unit: "g" },
    { spokenProduct: "developer", productId: "p_developer20", quantity: 60, unit: "ml" },
  ],
};

async function orderSoon(sessionId: string, code: string) {
  const r = await computeReplenishment(db(), sessionId, new Date());
  return r.find((x) => x.code === code)!;
}

async function service218Cost(sessionId: string) {
  const svc = (await loadServices(db(), sessionId)).find((x) => x.reference === "218")!;
  return (await getServiceCost(db(), sessionId, svc.id)).toString();
}

describe("golden path through the real ledger", () => {
  it("starts at 830 g Mocha, 3,000 ml developer, service 218 at ₹0, no Mocha alert", async () => {
    const { session } = await newSession();
    expect(await balance(session.id, "p_mocha53")).toBe("830");
    expect(await balance(session.id, "p_developer20")).toBe("3000");
    expect(await service218Cost(session.id)).toBe("0");
    const mocha = await orderSoon(session.id, "p_mocha53");
    expect(mocha.avgDaily!.toString()).toBe("70");
    expect(mocha.reorderPoint.toString()).toBe("800");
    expect(mocha.orderSoon).toBe(false);
    const bleach = await orderSoon(session.id, "p_bleach");
    expect(bleach.orderSoon).toBe(true);
    expect(bleach.daysOfCover!.toString()).toBe("2");
  });

  it("consumes, corrects and receives exactly as the PRD describes", async () => {
    const { session } = await newSession();

    // Event 1: preview does not change stock
    const draft = await prepareDraft(db(), session.id, consume);
    expect(draft.status).toBe("READY");
    expect(draft.totalCost).toBe("414");
    expect(draft.actor?.name).toBe("Priya");
    expect(draft.service?.reference).toBe("218");
    expect(await balance(session.id, "p_mocha53")).toBe("830");

    const r1 = await commitDraft(db(), session.id, draft.draftId, key());
    expect(r1.changes.find((c) => c.code === "p_mocha53")).toMatchObject({ before: "830", after: "790" });
    expect(r1.changes.find((c) => c.code === "p_developer20")).toMatchObject({ before: "3000", after: "2940" });
    expect(r1.service).toMatchObject({ reference: "218", costBefore: "0", costAfter: "414" });
    expect(r1.newAlerts.map((a) => a.code)).toContain("p_mocha53");
    // The business picture: service 218 is no longer unrecorded, one new order alert, money unchanged.
    expect(r1.outlook).toMatchObject({ thingsToDoBefore: 4, thingsToDoAfter: 4, moneyBefore: "7900", moneyAfter: "7900" });
    expect(r1.outlook!.cleared.map((c) => c.id)).toEqual(["missing-218"]);
    expect(r1.outlook!.added).toEqual([]);
    expect((await orderSoon(session.id, "p_mocha53")).orderSoon).toBe(true);

    // Event 2: correction
    const corr = await prepareDraft(db(), session.id, {
      intent: "CORRECT",
      source: "SIMULATOR",
      transcript: "On service 218, change developer from 60 to 50 ml.",
      lines: [],
      correction: { targetReference: "218", spokenProduct: "developer", oldQuantity: 60, newQuantity: 50, unit: "ml" },
    });
    expect(corr.status).toBe("READY");
    expect(corr.correction).toMatchObject({ previousQuantity: "60", newQuantity: "50", difference: "-10", stockBefore: "2940", stockAfter: "2950", costBefore: "414", costAfter: "405" });
    const r2 = await commitDraft(db(), session.id, corr.draftId, key());
    expect(r2.changes[0]).toMatchObject({ code: "p_developer20", before: "2940", after: "2950" });
    expect(r2.service).toMatchObject({ costAfter: "405" });
    expect(await service218Cost(session.id)).toBe("405");

    // Correcting again from 60 must fail: the ledger now says 50.
    const stale = await prepareDraft(db(), session.id, {
      intent: "CORRECT", source: "SIMULATOR", lines: [],
      correction: { targetReference: "218", spokenProduct: "developer", oldQuantity: 60, newQuantity: 55, unit: "ml" },
    });
    expect(stale.status).toBe("NEEDS_CLARIFICATION");
    expect(stale.issues.map((i) => i.code)).toContain("CORRECTION_OLD_MISMATCH");

    // Event 3: receipt in packs
    const rec = await prepareDraft(db(), session.id, {
      intent: "RECEIVE", source: "SIMULATOR", transcript: "We received two tubes of Mocha 5.3.",
      lines: [{ spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 2, unit: "tube" }],
    });
    expect(rec.lines[0].conversionText).toBe("2 tubes × 100 g = 200 g");
    expect(rec.lines[0].baseQuantity).toBe("200");
    const r3 = await commitDraft(db(), session.id, rec.draftId, key());
    expect(r3.changes[0]).toMatchObject({ before: "790", after: "990" });
    expect(r3.resolvedAlerts.map((a) => a.code)).toContain("p_mocha53");
    expect((await orderSoon(session.id, "p_mocha53")).orderSoon).toBe(false);
    expect(await balance(session.id, "p_developer20")).toBe("2950");
  });

  it("works for a different valid quantity too", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, { ...consume, lines: [{ productId: "p_mocha53", quantity: 25.5, unit: "grams" }] });
    expect(d.totalCost).toBe("229.5");
    const r = await commitDraft(db(), session.id, d.draftId, key());
    expect(r.changes[0].after).toBe("804.5");
    expect(r.newAlerts).toHaveLength(0);
  });

  it("records waste with its reason and cost", async () => {
    const { session } = await newSession();
    const missingReason = await prepareDraft(db(), session.id, { intent: "WASTE", source: "MANUAL", lines: [{ productId: "p_toner", quantity: 50, unit: "ml" }] });
    expect(missingReason.issues.map((i) => i.code)).toContain("WASTE_REASON_MISSING");
    const d = await prepareDraft(db(), session.id, { intent: "WASTE", source: "MANUAL", wasteReason: "Spilled", lines: [{ spokenProduct: "toner", quantity: 50, unit: "ml" }] });
    expect(d.status).toBe("READY");
    expect(d.totalCost).toBe("100");
    const r = await commitDraft(db(), session.id, d.draftId, key());
    expect(r.changes[0]).toMatchObject({ before: "250", after: "200" });
    // More logged waste means more money that needs a look.
    expect(r.outlook).toMatchObject({ moneyBefore: "7900", moneyAfter: "8000" });
  });
});

describe("safety", () => {
  it("rejects more than the recorded stock and saves nothing from a multi-line entry", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, {
      ...consume,
      lines: [
        { productId: "p_mocha53", quantity: 40, unit: "g" },
        { productId: "p_bleach", quantity: 150, unit: "g" },
      ],
    });
    expect(d.status).toBe("NEEDS_CLARIFICATION");
    expect(d.issues.find((i) => i.code === "INSUFFICIENT_STOCK")?.lineIndex).toBe(1);
    await expect(commitDraft(db(), session.id, d.draftId, key())).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
    expect(await balance(session.id, "p_mocha53")).toBe("830");
    expect(await balance(session.id, "p_bleach")).toBe("120");
  });

  it("does not double-deduct on a retry or double click", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, consume);
    const k = key();
    const [a, b] = await Promise.all([commitDraft(db(), session.id, d.draftId, k), commitDraft(db(), session.id, d.draftId, k)]);
    expect(a.transactionId).toBe(b.transactionId);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    const c = await commitDraft(db(), session.id, d.draftId, key());
    expect(c.transactionId).toBe(a.transactionId);
    expect(await balance(session.id, "p_mocha53")).toBe("790");
  });

  it("prevents two concurrent entries from spending the same stock", async () => {
    const { session } = await newSession();
    const take = { intent: "WASTE" as const, source: "MANUAL" as const, wasteReason: "Spilled", lines: [{ productId: "p_bleach", quantity: 100, unit: "g" }] };
    const d1 = await prepareDraft(db(), session.id, take);
    const d2 = await prepareDraft(db(), session.id, take);
    const results = await Promise.allSettled([commitDraft(db(), session.id, d1.draftId, key()), commitDraft(db(), session.id, d2.draftId, key())]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(LedgerError);
    expect(await balance(session.id, "p_bleach")).toBe("20");
  });

  it("does not trust product IDs from another catalogue and does not guess between products", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, {
      intent: "CONSUME", source: "VOICE",
      lines: [
        { spokenProduct: "mocha 5.35", productId: "p_mocha535", quantity: 10, unit: "g" },
        { spokenProduct: "cream", productId: null, quantity: 10, unit: "g", alternatives: ["p_keratin", "p_gel"] },
        { spokenProduct: "developer", productId: "p_developer20", quantity: 10, unit: "g" },
        { spokenProduct: "toner", productId: "p_toner", quantity: null, unit: "ml" },
      ],
    });
    const codes = d.issues.map((i) => `${i.lineIndex}:${i.code}`);
    expect(codes).toEqual(expect.arrayContaining(["0:PRODUCT_NOT_FOUND", "1:PRODUCT_AMBIGUOUS", "2:UNIT_UNSUPPORTED", "3:QUANTITY_MISSING"]));
    expect(d.lines[1].candidates.map((c) => c.code)).toEqual(["p_keratin", "p_gel"]);
    expect(d.status).toBe("NEEDS_CLARIFICATION");
  });

  it("flags unknown people and services instead of guessing", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, { ...consume, actorName: "Kavya", serviceReference: "999" });
    expect(d.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["EMPLOYEE_UNKNOWN", "SERVICE_UNKNOWN"]));
  });

  it("keeps sessions isolated and resets only the current one", async () => {
    const a = await newSession();
    const b = await newSession();
    const d = await prepareDraft(db(), a.session.id, consume);
    // Session B cannot commit session A's draft.
    await expect(commitDraft(db(), b.session.id, d.draftId, key())).rejects.toMatchObject({ code: "DRAFT_NOT_FOUND" });
    await commitDraft(db(), a.session.id, d.draftId, key());
    expect(await balance(a.session.id, "p_mocha53")).toBe("790");
    expect(await balance(b.session.id, "p_mocha53")).toBe("830");

    const d2 = await prepareDraft(db(), b.session.id, { ...consume, lines: [{ productId: "p_mocha53", quantity: 10, unit: "g" }] });
    await commitDraft(db(), b.session.id, d2.draftId, key());
    await resetSession(db(), a.session.id);
    expect(await balance(a.session.id, "p_mocha53")).toBe("830");
    expect(await balance(b.session.id, "p_mocha53")).toBe("820");
  });

  it("refuses expired drafts", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, consume, new Date(Date.now() - 31 * 60_000));
    await expect(commitDraft(db(), session.id, d.draftId, key())).rejects.toMatchObject({ code: "DRAFT_EXPIRED" });
  });

  it("asks for a second look when an amount is far from normal use, without blocking", async () => {
    const { session } = await newSession();
    const normal = await prepareDraft(db(), session.id, consume);
    expect(normal.issues.map((i) => i.code)).not.toContain("AMOUNT_UNUSUAL");
    const high = await prepareDraft(db(), session.id, { ...consume, lines: [{ productId: "p_mocha53", quantity: 400, unit: "g" }] });
    const warning = high.issues.find((i) => i.code === "AMOUNT_UNUSUAL")!;
    expect(warning).toMatchObject({ severity: "warning", lineIndex: 0 });
    expect(warning.message).toBe("That's about 6× more than usual. Mocha 5.3 usually takes around 70 g each time. Is 400 g right?");
    expect(high.status).toBe("READY");
    const low = await prepareDraft(db(), session.id, { ...consume, lines: [{ productId: "p_mocha53", quantity: 4, unit: "g" }] });
    expect(low.issues.find((i) => i.code === "AMOUNT_UNUSUAL")?.message).toContain("18× less than usual");
  });
});
