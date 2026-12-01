/**
 * Booking and cancelling appointments by voice: draft -> review -> confirm, with times
 * resolved in salon time, every clarification case, idempotent confirm and the audit trail.
 */
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { changeAppointments } from "@/lib/analytics/plan";
import { computeReadiness } from "@/lib/analytics/readiness";
import { resetSession } from "@/lib/demo/session";
import { handleInterpretation } from "@/lib/integrations/voice";
import { getBalances } from "@/lib/ledger/catalog";
import { commitDraft } from "@/lib/ledger/commit";
import { commitPlanDraft } from "@/lib/plan/commit";
import { chooseBookingTimes, prepareBookingDraft, prepareCancelDraft } from "@/lib/plan/prepare";
import type { PlanDraft } from "@/lib/plan/types";
import { addMinutes, businessDayStart } from "@/lib/time";
import { closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const fx = (id: string) => ({ ...VOICE_FIXTURES.find((f) => f.id === id)!.interpretation, requestId: `req-${id}` });
const tomorrowAt = (hour: number, minute = 0) => addMinutes(businessDayStart(new Date(), 1), hour * 60 + minute).toISOString();
const booking = (time: string | null, extra: Record<string, unknown> = {}) => ({ serviceType: "Colour service", day: "TOMORROW", time, spokenTime: time ?? "", ...extra });
const book = (bookings: unknown[], extra: Record<string, unknown> = {}) => ({ kind: "BOOK", source: "VOICE", transcript: "test booking", bookings, ...extra });
const cancel = (target: Record<string, unknown>) => ({ kind: "CANCEL_BOOKING", source: "VOICE", transcript: "test cancel", cancel: target });
const codes = (d: PlanDraft) => d.issues.map((i) => i.code);

async function bookedColour(sessionId: string) {
  return db()
    .select()
    .from(s.services)
    .where(and(eq(s.services.sessionId, sessionId), eq(s.services.serviceType, "Colour service"), eq(s.services.status, "BOOKED")));
}

async function planChanges(sessionId: string) {
  return db().select().from(s.planChanges).where(eq(s.planChanges.sessionId, sessionId)).orderBy(s.planChanges.createdAt);
}

const tomorrowColour = async (sessionId: string) => (await bookedColour(sessionId)).filter((x) => x.scheduledAt! >= businessDayStart(new Date(), 1));
const mochaNeeded = async (sessionId: string) => (await computeReadiness(db(), sessionId)).lines.find((l) => l.productCode === "p_mocha53")?.required ?? "0";

describe("booking: what the salon calls the service", () => {
  it("books 'hair colour' (and 'air colour', as speech-to-text hears it) as the salon's Colour service, shown on review", async () => {
    const { session } = await newSession();
    for (const spoken of ["hair colour", "air colour", "Hair Color"]) {
      const d = await prepareBookingDraft(db(), session.id, book([booking("11:00", { serviceType: spoken })]) as never);
      expect(d.appointments[0].serviceType, spoken).toBe("Colour service");
      expect(codes(d), spoken).not.toContain("SERVICE_TYPE_UNKNOWN");
    }
  });

  it("when no service came through, the sentence itself can name it: 'Add 3 air colour appointments' books Colour service", async () => {
    const { session } = await newSession();
    const d = await prepareBookingDraft(
      db(),
      session.id,
      book([booking("11:00", { serviceType: "" })], { transcript: "Add 3 air colour appointments for tomorrow." }) as never,
    );
    expect(d.appointments[0].serviceType).toBe("Colour service");
    const none = await prepareBookingDraft(db(), session.id, book([booking("11:00", { serviceType: "" })], { transcript: "Add three appointments tomorrow." }) as never);
    expect(codes(none)).toContain("SERVICE_TYPE_MISSING");
  });

  it("still asks when nothing fits, and recipes stay strict", async () => {
    const { session } = await newSession();
    const d = await prepareBookingDraft(db(), session.id, book([booking("11:00", { serviceType: "nail art" })]) as never);
    expect(codes(d)).toContain("SERVICE_TYPE_UNKNOWN");
  });
});

describe("booking: choosing times that weren't said", () => {
  it("'three hair colour appointments for tomorrow' asks for times; choosing them on review makes a ready draft that books three", async () => {
    const { session } = await newSession();
    const said = book([booking(null, { serviceType: "hair colour" }), booking(null, { serviceType: "hair colour" }), booking(null, { serviceType: "hair colour" })], {
      voiceIssues: [{ code: "BOOKING_COUNT_MISMATCH", field: "bookings", message: "You asked for 3 bookings but said 0 times." }],
    });
    const first = await prepareBookingDraft(db(), session.id, said as never);
    expect(first.status).toBe("NEEDS_CLARIFICATION");
    expect(first.appointments.every((a) => a.at === null && a.serviceType === "Colour service")).toBe(true);
    expect(await tomorrowColour(session.id)).toHaveLength(0);

    const chosen = await chooseBookingTimes(db(), session.id, first.draftId, { "0": "11:00", "1": "14:00", "2": "17:00" });
    expect(chosen).toMatchObject({ kind: "BOOK", status: "READY", issues: [] });
    expect(chosen.appointments.map((a) => a.at)).toEqual([tomorrowAt(11), tomorrowAt(14), tomorrowAt(17)]);
    expect(await tomorrowColour(session.id)).toHaveLength(0); // still nothing until Confirm

    await commitPlanDraft(db(), session.id, chosen.draftId);
    expect(await tomorrowColour(session.id)).toHaveLength(3);
    await expect(chooseBookingTimes(db(), session.id, chosen.draftId, { "0": "12:00" })).rejects.toThrow(/can't be changed/);
  });
});

describe("booking by voice", () => {
  it("turns 'three bookings tomorrow at 11, 2 and 5' into a draft at 11:00, 14:00 and 17:00 salon time, booking nothing yet", async () => {
    const { session } = await newSession();
    const r = await handleInterpretation(db(), session.id, fx("book-colour-tomorrow"), "SIMULATOR");
    expect(r.kind).toBe("DRAFT");
    const draft = r.kind === "DRAFT" ? (r.draft as PlanDraft) : null;
    expect(draft).toMatchObject({ kind: "BOOK", status: "READY", issues: [] });
    expect(draft!.appointments.map((a) => [a.serviceType, a.at])).toEqual([
      ["Colour service", tomorrowAt(11)],
      ["Colour service", tomorrowAt(14)],
      ["Colour service", tomorrowAt(17)],
    ]);
    expect(await tomorrowColour(session.id)).toHaveLength(0);
    expect(await planChanges(session.id)).toHaveLength(0);
  });

  it("books exactly once when the same draft is confirmed twice, in sequence or at the same time", async () => {
    const { session } = await newSession();
    const before = await getBalances(db(), session.id);
    const draft = await prepareBookingDraft(db(), session.id, book([booking("11:00"), booking("02:00"), booking("05:00")]));
    const first = await commitPlanDraft(db(), session.id, draft.draftId);
    const again = await commitPlanDraft(db(), session.id, draft.draftId);
    expect(first.replayed).toBe(false);
    expect(again).toEqual({ ...first, replayed: true });
    const rows = await tomorrowColour(session.id);
    expect(rows.map((x) => x.scheduledAt!.toISOString()).sort()).toEqual([tomorrowAt(11), tomorrowAt(14), tomorrowAt(17)]);
    expect(new Set(rows.map((x) => x.reference)).size).toBe(3);

    // Every booking is recorded once, from voice, with the transcript.
    const changes = await planChanges(session.id);
    expect(changes).toHaveLength(3);
    expect(changes.every((c) => c.kind === "BOOK" && c.source === "VOICE" && c.transcript === "test booking" && c.draftId === draft.draftId)).toBe(true);
    expect(changes.map((c) => (c.after as { scheduledAt: string }).scheduledAt).sort()).toEqual([tomorrowAt(11), tomorrowAt(14), tomorrowAt(17)]);

    // Tomorrow's readiness now includes their demand (60 g of Mocha each); stock is untouched.
    expect(await mochaNeeded(session.id)).toBe("180");
    expect(await getBalances(db(), session.id)).toEqual(before);

    // Two confirms racing on a new draft still book it once.
    const racing = await prepareBookingDraft(db(), session.id, book([booking("09:00"), booking("10:00"), booking("12:00")]));
    const [a, b] = await Promise.all([commitPlanDraft(db(), session.id, racing.draftId), commitPlanDraft(db(), session.id, racing.draftId)]);
    expect(a.appointments).toEqual(b.appointments);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    expect(await tomorrowColour(session.id)).toHaveLength(6);
  });

  it("re-checks for a duplicate when confirming, so two drafts for the same time can't both book it", async () => {
    const { session } = await newSession();
    const one = await prepareBookingDraft(db(), session.id, book([booking("04:00")]));
    const two = await prepareBookingDraft(db(), session.id, book([booking("04:00")]));
    expect(one.status).toBe("READY");
    expect(two.status).toBe("READY");
    await commitPlanDraft(db(), session.id, one.draftId);
    await expect(commitPlanDraft(db(), session.id, two.draftId)).rejects.toMatchObject({ code: "DRAFT_NOT_READY", details: { issues: [expect.objectContaining({ code: "BOOKING_DUPLICATE" })] } });
    expect(await tomorrowColour(session.id)).toHaveLength(1);
  });

  it("asks instead of guessing, with Confirm blocked, for every booking problem", async () => {
    const { session } = await newSession();
    const lateEvening = addMinutes(businessDayStart(new Date(), 0), 21 * 60);
    const cases: Array<[string, unknown, Date?]> = [
      ["SERVICE_TYPE_UNKNOWN", book([{ ...booking("02:00"), serviceType: "Haircut" }])],
      ["SERVICE_TYPE_MISSING", book([{ ...booking("02:00"), serviceType: "" }])],
      ["BOOKINGS_MISSING", book([])],
      ["COUNT_MISMATCH", book([booking("11:00"), booking("02:00")], { voiceIssues: [{ code: "BOOKING_COUNT_MISMATCH", field: "bookings", message: "You asked for 3 bookings but said 2 times." }] })],
      ["TIME_MISSING", book([booking("11:00"), booking("02:00"), booking(null)])],
      ["TIME_INVALID", book([booking("2pm")])],
      ["DAY_INVALID", book([booking("02:00", { day: "2026-13-40" })])],
      ["TIME_OUTSIDE_HOURS", book([booking("07:00", { meridiem: "AM" })])],
      ["TIME_PASSED", book([booking("02:00", { day: "2020-01-01" })])],
      ["DAY_MISSING", book([booking("10:00", { day: null })]), lateEvening],
      // Lightening 219 is already booked tomorrow at 11:00.
      ["BOOKING_DUPLICATE", book([booking("11:00", { serviceType: "Lightening" })])],
      ["BOOKING_DUPLICATE", book([booking("02:00"), booking("02:00")])],
    ];
    for (const [code, input, now] of cases) {
      const draft = await prepareBookingDraft(db(), session.id, input, now);
      expect(draft.status, code).toBe("NEEDS_CLARIFICATION");
      expect(codes(draft), code).toContain(code);
      await expect(commitPlanDraft(db(), session.id, draft.draftId, now), code).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
    }
    const missing = await prepareBookingDraft(db(), session.id, book([booking("11:00"), booking("02:00"), booking(null)]));
    expect(missing.issues.find((i) => i.code === "TIME_MISSING")?.message).toBe("What time is the third booking?");
    const unknown = await prepareBookingDraft(db(), session.id, book([{ ...booking("02:00"), serviceType: "Haircut" }]));
    expect(unknown.issues[0].message).toContain("Add what this service usually uses before booking it.");
    expect(await tomorrowColour(session.id)).toHaveLength(0);
    expect(await planChanges(session.id)).toHaveLength(0);
  });

  it("matches the salon's service type whatever the case, and stores its own name", async () => {
    const { session } = await newSession();
    const draft = await prepareBookingDraft(db(), session.id, book([{ ...booking("02:00"), serviceType: "colour" }]));
    expect(draft.status).toBe("READY");
    expect(draft.appointments[0].serviceType).toBe("Colour service");
  });
});

describe("cancelling by voice", () => {
  it("cancels the one 2 PM booking: its demand leaves readiness and no stock balance changes", async () => {
    const { session } = await newSession();
    const booked = await prepareBookingDraft(db(), session.id, book([booking("11:00"), booking("02:00"), booking("05:00")]));
    const saved = await commitPlanDraft(db(), session.id, booked.draftId);
    const twoPm = saved.appointments.find((a) => a.at === tomorrowAt(14))!;
    const balances = await getBalances(db(), session.id);
    expect(await mochaNeeded(session.id)).toBe("180");

    const r = await handleInterpretation(db(), session.id, fx("cancel-2pm"), "SIMULATOR");
    const draft = r.kind === "DRAFT" ? (r.draft as PlanDraft) : null;
    expect(draft).toMatchObject({ kind: "CANCEL_BOOKING", status: "READY", issues: [] });
    expect(draft!.appointments).toEqual([expect.objectContaining({ reference: twoPm.reference, serviceType: "Colour service", at: tomorrowAt(14) })]);
    expect(await tomorrowColour(session.id)).toHaveLength(3);

    const result = await commitPlanDraft(db(), session.id, draft!.draftId);
    expect(result.appointments).toEqual([{ reference: twoPm.reference, serviceType: "Colour service", at: tomorrowAt(14) }]);
    expect((await commitPlanDraft(db(), session.id, draft!.draftId)).replayed).toBe(true);
    const [row] = await db().select().from(s.services).where(and(eq(s.services.sessionId, session.id), eq(s.services.reference, twoPm.reference)));
    expect(row.status).toBe("CANCELLED");
    expect(await mochaNeeded(session.id)).toBe("120");
    expect(await getBalances(db(), session.id)).toEqual(balances);

    const audit = (await planChanges(session.id)).filter((c) => c.kind === "CANCEL");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ source: "VOICE", serviceId: row.id, before: { status: "BOOKED", reference: twoPm.reference }, after: { status: "CANCELLED" } });
  });

  it("lists every match when it isn't clear which one, and says when nothing matches", async () => {
    const { session } = await newSession();
    // Lightening 220 is booked tomorrow at 15:00; add a colour booking at the same time.
    await commitPlanDraft(db(), session.id, (await prepareBookingDraft(db(), session.id, book([booking("03:00")]))).draftId);

    const both = await prepareCancelDraft(db(), session.id, cancel({ time: "03:00" }));
    expect(both.status).toBe("NEEDS_CLARIFICATION");
    expect(codes(both)).toEqual(["CANCEL_AMBIGUOUS"]);
    expect(both.appointments.map((a) => a.serviceType).sort()).toEqual(["Colour service", "Lightening"]);
    await expect(commitPlanDraft(db(), session.id, both.draftId)).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });

    const one = await prepareCancelDraft(db(), session.id, cancel({ time: "03:00", serviceType: "lightening" }));
    expect(one.appointments.map((a) => a.reference)).toEqual(["220"]);
    expect((await prepareCancelDraft(db(), session.id, cancel({ reference: "219" }))).appointments.map((a) => a.reference)).toEqual(["219"]);

    const none = await prepareCancelDraft(db(), session.id, cancel({ time: "09:00", meridiem: "PM" }));
    expect(codes(none)).toEqual(["CANCEL_NO_MATCH"]);
    expect(none.issues[0].message).toBe("No booked appointment matches at 9:00 PM. Nothing will change.");
    expect(codes(await prepareCancelDraft(db(), session.id, cancel({})))).toEqual(["CANCEL_TARGET_MISSING"]);
    expect(codes(await prepareCancelDraft(db(), session.id, cancel({ time: "07:00", meridiem: "AM" })))).toEqual(["TIME_OUTSIDE_HOURS"]);
    expect(await planChanges(session.id)).toHaveLength(1);
  });

  it("won't cancel a booking that was cancelled after the review", async () => {
    const { session } = await newSession();
    const first = await prepareCancelDraft(db(), session.id, cancel({ reference: "219" }));
    const second = await prepareCancelDraft(db(), session.id, cancel({ reference: "219" }));
    await commitPlanDraft(db(), session.id, first.draftId);
    await expect(commitPlanDraft(db(), session.id, second.draftId)).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
    expect((await planChanges(session.id)).filter((c) => c.kind === "CANCEL")).toHaveLength(1);
  });
});

describe("plan screen changes are recorded", () => {
  it("the + button records one BOOK plan change from the screen, and − one CANCEL", async () => {
    const { session } = await newSession();
    const added = await changeAppointments(db(), session.id, { serviceType: "Lightening", change: 1 });
    let changes = await planChanges(session.id);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "BOOK", source: "SCREEN", serviceType: "Lightening", transcript: null, before: null, after: { reference: added.reference, status: "BOOKED" } });

    await changeAppointments(db(), session.id, { serviceType: "Lightening", change: -1 });
    changes = await planChanges(session.id);
    expect(changes.map((c) => [c.kind, c.source])).toEqual([
      ["BOOK", "SCREEN"],
      ["CANCEL", "SCREEN"],
    ]);

    // Reset demo clears the audit trail with the plan it describes.
    await resetSession(db(), session.id);
    expect(await planChanges(session.id)).toHaveLength(0);
  });
});

describe("stock drafts are unchanged", () => {
  it("still save through the stock commit, and plan drafts can't be committed as stock", async () => {
    const { session } = await newSession();
    const r = await handleInterpretation(db(), session.id, fx("consume-service-218"), "SIMULATOR");
    expect(r.kind).toBe("DRAFT");
    if (r.kind !== "DRAFT") return;
    const [row] = await db().select().from(s.demoDrafts).where(eq(s.demoDrafts.id, r.draft.draftId));
    expect((row.proposal as { kind?: string }).kind).toBe("STOCK");
    await commitDraft(db(), session.id, r.draft.draftId, key());

    const plan = await prepareBookingDraft(db(), session.id, book([booking("02:00")]));
    await expect(commitDraft(db(), session.id, plan.draftId, key())).rejects.toThrow();
    expect(await tomorrowColour(session.id)).toHaveLength(0);
  });
});
