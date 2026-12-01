/**
 * Multi-step business journeys on the fixed sample salon, with expected values worked out by hand
 * (never by calling the functions under test to produce them).
 *
 * Starting state: bleach powder 120 g recorded (₹2.80 per g, tins of 500 g, supplier 3 days);
 * tomorrow: Lightening at 11:00 (219) and 15:00 (220); Lightening needs 50 g bleach each.
 */
import { afterAll, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { answerQuestion } from "@/lib/analytics/questions";
import { computeReadiness } from "@/lib/analytics/readiness";
import { getDashboard } from "@/lib/analytics/views";
import { handleInterpretation } from "@/lib/integrations/voice";
import { commitDraft } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { commitPlanDraft } from "@/lib/plan/commit";
import { prepareBookingDraft, prepareCancelDraft } from "@/lib/plan/prepare";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const bleach = (r: Awaited<ReturnType<typeof computeReadiness>>) => r.lines.find((l) => l.productCode === "p_bleach")!;
const txCount = async (sessionId: string) =>
  (await db().select({ n: count() }).from(s.inventoryTransactions).where(eq(s.inventoryTransactions.sessionId, sessionId)))[0].n;

async function record(sessionId: string, intent: "CONSUME" | "RECEIVE", quantity: number, unit: string, serviceReference?: string) {
  const d = await prepareDraft(db(), sessionId, {
    intent, source: "MANUAL", actorName: intent === "CONSUME" ? "Priya" : undefined, serviceReference,
    lines: [{ productId: "p_bleach", quantity, unit }],
  });
  return commitDraft(db(), sessionId, d.draftId, key());
}

describe("Scenario 1: bookings create demand, never consumption", () => {
  it("two more lightening bookings: 4 × 50 g = 200 g needed, 120 g recorded, 80 g short; stock and ledger untouched", async () => {
    const { session } = await newSession();
    const before = await txCount(session.id);
    const d = await prepareBookingDraft(db(), session.id, {
      kind: "BOOK", source: "VOICE", transcript: "Add two lightening appointments tomorrow at 10 and 5",
      bookings: [
        { serviceType: "Lightening", day: "TOMORROW", time: "10:00", spokenTime: "10" },
        { serviceType: "Lightening", day: "TOMORROW", time: "05:00", spokenTime: "5" },
      ],
    });
    expect(d.status).toBe("READY");
    await commitPlanDraft(db(), session.id, d.draftId);
    const r = await computeReadiness(db(), session.id);
    expect(bleach(r)).toMatchObject({ required: "200", available: "120", shortage: "80" });
    expect(r.status).toBe("AT_RISK");
    expect(await balance(session.id, "p_bleach")).toBe("120");
    expect(await txCount(session.id)).toBe(before);
  });
});

describe("Scenario 3: deliveries count only when received", () => {
  it("after 40 g used (80 g, 20 g short), a 10 g partial delivery leaves 10 g short; the rest covers it", async () => {
    const { session } = await newSession();
    await record(session.id, "CONSUME", 40, "g", "218");
    expect(bleach(await computeReadiness(db(), session.id))).toMatchObject({ available: "80", shortage: "20" });
    await record(session.id, "RECEIVE", 10, "g");
    expect(bleach(await computeReadiness(db(), session.id))).toMatchObject({ available: "90", shortage: "10" });
    await record(session.id, "RECEIVE", 1, "tin");
    const r = await computeReadiness(db(), session.id);
    expect(bleach(r)).toMatchObject({ available: "590", shortage: "0", surplus: "490" });
    expect(r.status).toBe("COVERED");
  });
});

describe("Scenario 4: cancelling a booking changes demand, not past use", () => {
  it("40 g used today, then booking 220 cancelled: 80 g recorded, 50 g needed, 30 g to spare; the 40 g stays used", async () => {
    const { session } = await newSession();
    await record(session.id, "CONSUME", 40, "g", "218");
    const c = await prepareCancelDraft(db(), session.id, { kind: "CANCEL_BOOKING", source: "VOICE", transcript: "Cancel service 220", cancel: { reference: "220" } });
    expect(c.status).toBe("READY");
    await commitPlanDraft(db(), session.id, c.draftId);
    const r = await computeReadiness(db(), session.id);
    expect(bleach(r)).toMatchObject({ available: "80", required: "50", surplus: "30" });
    expect(await balance(session.id, "p_bleach")).toBe("80");
  });
});

describe("Scenario 8: one answer, whichever way you ask", () => {
  it("readiness by voice, by typed question and on the dashboard shows the same figures from the same data", async () => {
    const { session } = await newSession();
    await record(session.id, "CONSUME", 40, "g", "218");
    const engine = await computeReadiness(db(), session.id);
    const dashboard = (await getDashboard(db(), session.id)).readiness;
    const typed = await answerQuestion(db(), session.id, { kind: "TOMORROW_READINESS" });
    const fx = VOICE_FIXTURES.find((f) => f.id === "ask-ready-tomorrow")!.interpretation;
    const spoken = await handleInterpretation(db(), session.id, { ...fx, requestId: "s8" }, "SIMULATOR");
    expect(spoken.kind).toBe("ANSWER");
    const voiceAnswer = spoken.kind === "ANSWER" ? spoken.answer : null;

    // Hand-worked: 120 - 40 = 80 g recorded; 2 × 50 = 100 g needed; 20 g short.
    for (const r of [engine, dashboard]) expect(bleach(r)).toMatchObject({ available: "80", required: "100", shortage: "20" });
    for (const a of [typed, voiceAnswer!]) {
      expect(a.answer).toBe(typed.answer);
      expect(a.answer).toContain("100 g of bleach powder");
      expect(a.answer).toContain("80 g");
      expect(a.answer).toContain("20 g short");
    }
  });
});
