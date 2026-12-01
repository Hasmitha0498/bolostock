import { afterAll, describe, expect, it } from "vitest";
import { eq, and } from "drizzle-orm";
import * as s from "@/db/schema";
import { computeReadiness } from "@/lib/analytics/readiness";
import { computeInsights } from "@/lib/analytics/insights";
import { setRequirement } from "@/lib/analytics/plan";
import { answerQuestion } from "@/lib/analytics/questions";
import { getDashboard } from "@/lib/analytics/views";
import { commitDraft } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { commitReversal, prepareUndoDraft } from "@/lib/ledger/reverse";
import { READINESS_SCENARIO as S, scenarioExpectations } from "@/lib/demo/scenario";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);
const E = scenarioExpectations();
const bleach = (r: Awaited<ReturnType<typeof computeReadiness>>) => r.lines.find((l) => l.productCode === S.productCode)!;

async function useBleach(sessionId: string) {
  const d = await prepareDraft(db(), sessionId, {
    intent: "CONSUME", source: "MANUAL", transcript: S.heroSentence, actorName: "Priya", serviceReference: "218",
    lines: [{ productId: S.productCode, quantity: S.consumedTodayGrams, unit: "g" }],
  });
  return commitDraft(db(), sessionId, d.draftId, key());
}

describe("tomorrow's readiness (canonical scenario)", () => {
  it("Test 1: before the entry, 120 g covers the 100 g planned, 20 g to spare", async () => {
    const { session } = await newSession();
    const r = await computeReadiness(db(), session.id);
    expect(r.services).toEqual([{ serviceType: S.serviceType, appointments: S.plannedAppointments, references: ["219", "220"], hasEstimates: true }]);
    expect(bleach(r)).toMatchObject({ required: String(E.before.required), available: String(E.before.available), shortage: "0", surplus: String(E.before.surplus) });
    expect(r.status).toBe("COVERED");
    // Units already in the product's name are not repeated ("40 foil sheets", not "40 sheets of foil sheets").
    expect(r.summary).toContain("100 g of bleach powder, 40 foil sheets, 200 ml of developer 20 vol");
    expect((await computeInsights(db(), session.id)).cards.some((c) => c.kind === "READINESS")).toBe(false);
  });

  it("Test 2 and 4: 40 g used makes it 20 g short; a 500 g tin covers it again", async () => {
    const { session } = await newSession();
    const used = await useBleach(session.id);
    expect(used.changes[0]).toMatchObject({ before: "120", after: String(E.afterUse.available) });
    expect(used.outlook!.added.map((c) => c.id)).toContain("readiness-p_bleach");
    const r = await computeReadiness(db(), session.id);
    expect(r.status).toBe("AT_RISK");
    expect(bleach(r)).toMatchObject({ required: String(E.afterUse.required), available: String(E.afterUse.available), shortage: String(E.afterUse.shortage) });
    expect(r.summary).toBe("Your 2 lightening appointments are expected to need 100 g of bleach powder. You have 80 g recorded. That's about 20 g short.");
    expect(r.actions[1]).toContain("takes about 3 days");
    const cards = (await computeInsights(db(), session.id)).cards;
    expect(cards[0]).toMatchObject({ id: "readiness-p_bleach", productName: "Check bleach powder for tomorrow", headline: "About 20 g short" });
    // Home shows readiness as its hero, so its attention slot shows the next card instead of repeating it.
    const dash = await getDashboard(db(), session.id);
    expect(dash.readiness.status).toBe("AT_RISK");
    expect(dash.priority?.kind).not.toBe("READINESS");

    const d = await prepareDraft(db(), session.id, { intent: "RECEIVE", source: "MANUAL", lines: [{ productId: S.productCode, quantity: 1, unit: "tin" }] });
    expect(d.lines[0].conversionText).toBe(`1 tin × ${S.receiptPackGrams} g = ${S.receiptPackGrams} g`);
    const rec = await commitDraft(db(), session.id, d.draftId, key());
    expect(rec.changes[0].after).toBe(String(E.afterReceipt.available));
    expect(rec.outlook!.cleared.map((c) => c.id)).toContain("readiness-p_bleach");
    const after = await computeReadiness(db(), session.id);
    expect(after.status).toBe("COVERED");
    expect(bleach(after)).toMatchObject({ available: "580", surplus: String(E.afterReceipt.surplus), shortage: "0" });
  });

  it("Test 3: the what-if adds one appointment without booking or saving anything", async () => {
    const { session } = await newSession();
    await useBleach(session.id);
    const what = await computeReadiness(db(), session.id, new Date(), { extra: { serviceType: S.serviceType, count: S.extraAppointmentCount } });
    expect(bleach(what)).toMatchObject({ required: String(E.withExtra.required), available: "80", shortage: String(E.withExtra.shortage) });
    expect(what.hypothetical).toEqual({ serviceType: "Lightening", count: 1 });
    const booked = await db().select().from(s.services).where(and(eq(s.services.sessionId, session.id), eq(s.services.serviceType, "Lightening")));
    expect(booked).toHaveLength(2);
    expect(await balance(session.id, S.productCode)).toBe("80");
    const answer = await answerQuestion(db(), session.id, { kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 1 });
    expect(answer.answer).toBe("If you take 1 more lightening appointment, you'd need 150 g of bleach powder. You have 80 g recorded, so you'd be about 70 g short. This is a what-if: nothing has been booked.");
  });

  it("Test 5: a planned service with no material estimate needs checking, never 'covered'", async () => {
    const { session } = await newSession();
    await db().delete(s.serviceMaterialRequirements).where(and(eq(s.serviceMaterialRequirements.sessionId, session.id), eq(s.serviceMaterialRequirements.serviceType, "Lightening")));
    const r = await computeReadiness(db(), session.id);
    expect(r.status).toBe("NEEDS_CHECKING");
    expect(r.missingEstimates).toEqual(["Lightening"]);
    expect(r.headline).toBe("We need to check a few details before confirming tomorrow's stock");
  });

  it("answers the readiness questions from the ledger", async () => {
    const { session } = await newSession();
    expect((await answerQuestion(db(), session.id, { kind: "TOMORROW_READINESS" })).title).toBe("Looks covered");
    await useBleach(session.id);
    const ready = await answerQuestion(db(), session.id, { kind: "TOMORROW_READINESS" });
    expect(ready.title).toBe("Needs attention");
    expect((await answerQuestion(db(), session.id, { kind: "MATERIAL_SHORTAGE" })).answer).toBe("For tomorrow's planned services: Bleach powder is about 20 g short.");
    const todo = await answerQuestion(db(), session.id, { kind: "RECOMMENDED_ACTION" });
    expect(todo.evidence[0].value).toBe("Check how much bleach powder is actually on the shelf.");
  });

  it("keeps sessions separate", async () => {
    const a = await newSession();
    const b = await newSession();
    await useBleach(a.session.id);
    expect((await computeReadiness(db(), a.session.id)).status).toBe("AT_RISK");
    expect((await computeReadiness(db(), b.session.id)).status).toBe("COVERED");
  });
});

describe("which bookings are at risk tomorrow", () => {
  const tomorrowsServices = (sessionId: string) => db().select().from(s.services).where(eq(s.services.sessionId, sessionId)).orderBy(s.services.reference);

  it("names both lightening bookings when bleach is 80 g short, and changes nothing", async () => {
    const { session } = await newSession();
    // Two lightening bookings at 11:00 and 15:00, each needing 100 g bleach, with 120 g in stock.
    await setRequirement(db(), session.id, { serviceType: "Lightening", productId: "p_bleach", quantity: "100" });
    const before = await tomorrowsServices(session.id);
    expect(bleach(await computeReadiness(db(), session.id))).toMatchObject({ required: "200", available: "120", shortage: "80" });

    const a = await answerQuestion(db(), session.id, { kind: "AT_RISK_BOOKINGS" });
    expect(a.title).toBe("Bookings at risk");
    expect(a.answer).toBe("2 bookings tomorrow are at risk: Lightening at 11:00 AM (service 219) and Lightening at 3:00 PM (service 220). Bleach powder is about 80 g short. These bookings share the same stock, so BoloStock doesn't pick one: whichever is served last may run short.");
    expect(a.evidence.map((e) => [e.label, e.value])).toEqual([
      ["11:00 AM · service 219", "Lightening"],
      ["3:00 PM · service 220", "Lightening"],
      ["Bleach powder", "About 80 g short"],
    ]);
    expect(a.evidence[0].detail).toBe("Needs bleach powder, which is short");

    expect(await tomorrowsServices(session.id)).toEqual(before);
    expect(await balance(session.id, S.productCode)).toBe("120");
  });

  it("says no booking is at risk when everything needed is covered", async () => {
    const { session } = await newSession();
    const a = await answerQuestion(db(), session.id, { kind: "AT_RISK_BOOKINGS" });
    expect(a.title).toBe("Nothing at risk");
    expect(a.answer).toBe("No booking is at risk tomorrow. Recorded stock covers every booked appointment.");
    expect(a.evidence).toEqual([]);
  });

  it("says bookings without estimates can't be checked, instead of calling them safe", async () => {
    const { session } = await newSession();
    await db().delete(s.serviceMaterialRequirements).where(and(eq(s.serviceMaterialRequirements.sessionId, session.id), eq(s.serviceMaterialRequirements.serviceType, "Lightening")));
    const a = await answerQuestion(db(), session.id, { kind: "AT_RISK_BOOKINGS" });
    expect(a.title).toBe("Needs checking");
    expect(a.answer).toBe(
      "We can't check 2 bookings yet, because Lightening has no material estimates: Lightening at 11:00 AM (service 219) and Lightening at 3:00 PM (service 220).",
    );
    expect(a.answer).not.toContain("No booking is at risk");
  });
});

/**
 * Bookings create demand; recorded use is consumption. They must never both count for the same appointment.
 * Expected values are worked out by hand from the fixed sample salon: bleach 120 g, bookings 219 and 220 tomorrow,
 * 50 g each.
 */
describe("bookings and recorded use are never counted twice", () => {
  it("use recorded against tomorrow's booking 219 makes it done: 80 g recorded, only 220 needs 50 g, 30 g to spare", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, {
      intent: "CONSUME", source: "MANUAL", actorName: "Priya", serviceReference: "219",
      lines: [{ productId: "p_bleach", quantity: 40, unit: "g" }],
    });
    await commitDraft(db(), session.id, d.draftId, key());
    const r = await computeReadiness(db(), session.id);
    expect(r.alreadyRecorded).toEqual(["219"]);
    expect(r.summary).toContain("Service 219 already has its use recorded, so it isn't counted again.");
    expect(r.services).toEqual([{ serviceType: "Lightening", appointments: 1, references: ["220"], hasEstimates: true }]);
    expect(bleach(r)).toMatchObject({ available: "80", required: "50", shortage: "0", surplus: "30" });
    expect(r.status).toBe("COVERED");
  });

  it("undoing that use puts booking 219's demand back: 120 g recorded, 100 g needed, 20 g to spare", async () => {
    const { session } = await newSession();
    const d = await prepareDraft(db(), session.id, {
      intent: "CONSUME", source: "MANUAL", actorName: "Priya", serviceReference: "219",
      lines: [{ productId: "p_bleach", quantity: 40, unit: "g" }],
    });
    await commitDraft(db(), session.id, d.draftId, key());
    const undo = await prepareUndoDraft(db(), session.id, { kind: "UNDO", source: "SIMULATOR", transcript: null, requestId: null });
    await commitReversal(db(), session.id, undo!.draftId);
    const r = await computeReadiness(db(), session.id);
    expect(r.alreadyRecorded).toEqual([]);
    expect(bleach(r)).toMatchObject({ available: "120", required: "100", surplus: "20" });
  });

  it("use recorded today for today's service 218 doesn't change tomorrow's demand (100 g), only the stock (80 g)", async () => {
    const { session } = await newSession();
    await useBleach(session.id);
    const r = await computeReadiness(db(), session.id);
    expect(r.alreadyRecorded).toEqual([]);
    expect(bleach(r)).toMatchObject({ available: "80", required: "100", shortage: "20" });
  });
});
