import { afterAll, describe, expect, it } from "vitest";
import { answerQuestion } from "@/lib/analytics/questions";
import { computeInsights } from "@/lib/analytics/insights";
import { computeReplenishment } from "@/lib/analytics/replenishment";
import { businessDateKey, businessDayStart } from "@/lib/time";
import { getDashboard, getTransactionDetail } from "@/lib/analytics/views";
import { commitDraft } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

describe("intelligence from the ledger", () => {
  it("starts with four things to check: bleach order, service 218 not recorded, toner waste, argan excess", async () => {
    const { session } = await newSession();
    const { cards } = await computeInsights(db(), session.id);
    expect(cards.map((c) => c.id)).toEqual(["order-p_bleach", "missing-218", "waste-p_toner", "excess-p_argan"]);
    const missing = cards[1];
    expect(missing.what).toContain("Service 218 with Priya started today");
    expect(missing.action.href).toBe("/entry/manual?service=218");
    const waste = cards[2];
    expect(waste.headline).toBe("50 ml");
    expect(waste.figures).toEqual(expect.arrayContaining([{ label: "Cost", value: "₹100" }, { label: "Reason", value: "Spilled" }]));
    const bleach = cards[0];
    expect(bleach.headline).toBe("120 g left");
    expect(bleach.todo).toContain("2 tins (1,000 g)");
    const dash = await getDashboard(db(), session.id);
    expect(dash.productsTracked).toBe(10);
    expect(dash.thingsToCheck).toBe(4);
    // Money view uses recorded values only: ₹100 toner waste + 12 argan bottles × ₹650 on the shelf.
    expect(dash.moneyWatch).toMatchObject({
      wasted: "100",
      idle: "7800",
      total: "7900",
      idleProducts: ["Argan serum"],
      runningOut: ["Bleach powder"],
      unrecorded: ["Service 218"],
    });
    expect(dash.priority?.productName).toBe("Bleach powder");
    expect(dash.recentActivity).toHaveLength(5);
  });

  it("updates cards, costs and answers after real entries, keeping the original in history", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, {
      intent: "CONSUME", source: "MANUAL", serviceReference: "218",
      lines: [{ productId: "p_mocha53", quantity: 40, unit: "g" }, { productId: "p_developer20", quantity: 60, unit: "ml" }],
    });
    const r = await commitDraft(db(), session.id, d.draftId, key());
    const ids = (await computeInsights(db(), session.id)).cards.map((c) => c.id);
    expect(ids.slice(0, 2)).toEqual(["order-p_bleach", "order-p_mocha53"]);
    // Recording use for service 218 clears its "nothing recorded" card.
    expect(ids).not.toContain("missing-218");
    const order = await answerQuestion(db(), session.id, { kind: "LOW_STOCK" });
    expect(order.answer).toBe("Bleach powder and Mocha 5.3 are below their order levels.");
    const mochaEvidence = order.supported ? order.evidence.find((e) => e.label === "Mocha 5.3") : undefined;
    expect(mochaEvidence?.detail).toMatch(/^Order level 800 g\. Suggested order: 10 tubes \(1,000 g\)\. About ₹9,000 at the catalogue price\. Ordered today, it would arrive around /);
    const mochaCard = (await computeInsights(db(), session.id)).cards.find((c) => c.id === "order-p_mocha53")!;
    expect(mochaCard.calculation[1]).toBe("Order level: 70 g a day × 10 days delivery + 100 g buffer = 800 g.");
    expect(mochaCard.todo).toContain("10 tubes (1,000 g)");

    const c = await prepareDraft(db(), session.id, {
      intent: "CORRECT", source: "MANUAL", lines: [],
      correction: { targetTransactionId: r.transactionId, productId: "p_developer20", newQuantity: 50, unit: "ml" },
    });
    await commitDraft(db(), session.id, c.draftId, key());
    const detail = (await getTransactionDetail(db(), session.id, r.transactionId))!;
    const dev = detail.effectiveLines.find((l) => l.productCode === "p_developer20")!;
    expect(dev.baseQuantity).toBe("60");
    expect(dev.currentQuantity).toBe("50");
    expect(dev.history[0]).toMatchObject({ previous: "60", next: "50", difference: "-10" });
    expect(detail.totalCost).toBe("405");
    expect(detail.serviceCost).toBe("405");
    expect(detail.corrections).toHaveLength(1);

    const cost = await answerQuestion(db(), session.id, { kind: "USAGE_COST", period: "TODAY" });
    expect(cost.answer).toBe("Mocha 5.3 cost the most today: ₹360 of recorded use.");
  });

  it("says when there is not enough information", async () => {
    const { session } = await newSession();
    const today = await answerQuestion(db(), session.id, { kind: "USAGE_COST", period: "TODAY" });
    expect(today.title).toBe("We don't have enough information yet.");
    const product = await answerQuestion(db(), session.id, { kind: "CURRENT_STOCK", productId: null });
    expect(product.needsProduct).toBe(true);
  });
});

describe("purchase suggestion: packs, cost and arrival (hand-worked values)", () => {
  it("bleach: 2 tins = 1,000 g at ₹2.80 per g is about ₹2,800; with a 3-day supplier it arrives 3 business days from today", async () => {
    const { session } = await newSession();
    const now = new Date();
    const r = (await computeReplenishment(db(), session.id, now)).find((x) => x.code === "p_bleach")!;
    expect(r.suggestion).toMatchObject({ packs: 2, packUnit: "tin", baseQuantity: "1000", estimatedCost: "2800" });
    expect(r.suggestion!.arrivesBy).toBe(businessDateKey(businessDayStart(now, 3)));
    // A suggestion never changes stock: nothing is ordered or received.
    expect(r.balance.toString()).toBe("120");
  });
});

describe("the sample salon at any hour", () => {
  // 18:32 UTC is 00:02 IST: today has only just begun, so service 218 must not land in the future.
  it.each(["00:02", "00:20", "09:00", "23:50"])("service 218 has started and shows as not recorded at %s IST", async (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    const now = new Date(businessDayStart(new Date(), 0).getTime() + (h * 60 + m) * 60_000);
    const { session } = await newSession(now);
    const ids = (await computeInsights(db(), session.id, now)).cards.map((c) => c.id);
    expect(ids).toContain("missing-218");
  });
});
