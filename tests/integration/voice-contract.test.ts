import { afterAll, describe, expect, it } from "vitest";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { handleInterpretation, getVoiceStatus, type InterpretResult } from "@/lib/integrations/voice";
import { commitDraft } from "@/lib/ledger/commit";
import { parseAnyVoiceInterpretation, parseVoiceInterpretation } from "@/packages/contracts/voice-schema";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

/** The stock draft of an interpretation result, if it is one. */
const stockDraft = (r: InterpretResult) => (r.kind === "DRAFT" && "intent" in r.draft ? r.draft : null);

const fx = (id: string) => ({ ...VOICE_FIXTURES.find((f) => f.id === id)!.interpretation, requestId: `req-${id}` });

describe("voice contract v1", () => {
  it("accepts every fixture and rejects unknown or malformed fields", () => {
    for (const f of VOICE_FIXTURES) expect(parseAnyVoiceInterpretation({ ...f.interpretation, requestId: "r1" }).ok, f.id).toBe(true);
    expect(parseVoiceInterpretation({ ...fx("consume-service-218"), deductStock: true }).ok).toBe(false);
    expect(parseVoiceInterpretation({ ...fx("consume-service-218"), schemaVersion: "2.0" }).ok).toBe(false);
    expect(parseVoiceInterpretation({ ...fx("consume-service-218"), lines: [{ spokenProduct: "x", productId: null, quantity: "40", unit: "g" }] }).ok).toBe(false);
  });

  it("accepts v1.1 readiness questions and keeps v1.0 valid", () => {
    expect(parseAnyVoiceInterpretation({ ...fx("ask-one-more") }).ok).toBe(true);
    expect(parseAnyVoiceInterpretation({ ...fx("ask-what-to-order") }).ok).toBe(true);
    // New question kinds need schemaVersion 1.1; a v1.0 message can't use them.
    expect(parseAnyVoiceInterpretation({ ...fx("ask-one-more"), schemaVersion: "1.0" }).ok).toBe(false);
    expect(parseAnyVoiceInterpretation({ ...fx("ask-one-more"), question: { kind: "SERVICE_CAPACITY", count: 1.5 } }).ok).toBe(false);
    // The frozen v1.0 parser is unchanged: v1.0 in, v1.0 out, so existing voice code keeps compiling.
    for (const f of VOICE_FIXTURES.filter((x) => x.interpretation.schemaVersion === "1.0")) expect(parseVoiceInterpretation({ ...f.interpretation, requestId: "r1" }).ok, f.id).toBe(true);
    expect(parseVoiceInterpretation({ ...fx("ask-one-more") }).ok).toBe(false);
  });

  const v12 = (extra: Record<string, unknown>) => ({
    schemaVersion: "1.2",
    requestId: "r12",
    transcript: "x",
    locale: "en-IN",
    status: "READY",
    lines: [],
    issues: [],
    ...extra,
  });
  const book = v12({
    intent: "BOOK",
    bookings: [
      { serviceType: "Hair colour", day: "TOMORROW", time: "11:00", spokenTime: "11" },
      { serviceType: "Hair colour", day: "TOMORROW", time: "02:00", spokenTime: "2" },
      { serviceType: "Hair colour", day: "2026-12-03", time: "05:00", spokenTime: "5 pm", meridiem: "PM" },
    ],
  });

  it("accepts v1.2 plan changes, undo and at-risk bookings, and keeps v1.0 and v1.1 valid", () => {
    expect(parseAnyVoiceInterpretation(book).ok).toBe(true);
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ serviceType: "Haircut", day: null, time: null, spokenTime: "" }] })).ok).toBe(true);
    expect(parseAnyVoiceInterpretation(v12({ intent: "CANCEL_BOOKING", cancel: { time: "02:00" } })).ok).toBe(true);
    expect(parseAnyVoiceInterpretation(v12({ intent: "CANCEL_BOOKING", cancel: { reference: "219" } })).ok).toBe(true);
    expect(
      parseAnyVoiceInterpretation(
        v12({ intent: "SET_RECIPE", recipe: { serviceType: "Hair colour", lines: [{ spokenProduct: "colour", productId: null, quantity: 60, unit: "g" }] } }),
      ).ok,
    ).toBe(true);
    expect(parseAnyVoiceInterpretation(v12({ intent: "UNDO" })).ok).toBe(true);
    expect(parseAnyVoiceInterpretation(v12({ intent: "ASK", question: { kind: "AT_RISK_BOOKINGS", period: null } })).ok).toBe(true);
    // Earlier versions are unchanged and still accepted.
    expect(parseAnyVoiceInterpretation({ ...fx("consume-service-218") }).ok).toBe(true);
    expect(parseAnyVoiceInterpretation({ ...fx("ask-one-more") }).ok).toBe(true);
    // v1.0 and v1.1 messages and the frozen parser can't carry v1.2 content.
    expect(parseAnyVoiceInterpretation({ ...book, schemaVersion: "1.1" }).ok).toBe(false);
    expect(parseAnyVoiceInterpretation({ ...fx("consume-service-218"), intent: "UNDO" }).ok).toBe(false);
    expect(parseAnyVoiceInterpretation({ ...v12({ intent: "ASK", question: { kind: "AT_RISK_BOOKINGS" } }), schemaVersion: "1.1" }).ok).toBe(false);
    expect(parseVoiceInterpretation(book).ok).toBe(false);
  });

  it("rejects malformed v1.2 fields", () => {
    const booking = { serviceType: "Haircut", day: "TOMORROW", time: "02:00", spokenTime: "2" };
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ ...booking, time: "25:00" }] })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ ...booking, time: "2pm" }] })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ ...booking, day: "next week" }] })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ ...booking, meridiem: "EVENING" }] })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "BOOK", bookings: [{ ...booking, scheduledAt: "2026-12-02T08:30:00Z" }] })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "CANCEL_BOOKING", cancel: { reference: "219", status: "CANCELLED" } })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "SET_RECIPE", recipe: { serviceType: "Hair colour", lines: [{ spokenProduct: "colour", productId: null, quantity: "60", unit: "g" }] } })).ok).toBe(false);
    expect(parseAnyVoiceInterpretation(v12({ intent: "RESERVE" })).ok).toBe(false);
  });

  it("does not act on v1.2 requests until they are routed", async () => {
    const { session } = await newSession();
    const recipe = v12({ intent: "SET_RECIPE", recipe: { serviceType: "Colour service", lines: [{ spokenProduct: "colour", productId: "p_mocha53", quantity: 60, unit: "g" }] } });
    for (const raw of [recipe, v12({ intent: "UNDO" }), v12({ intent: "ASK", question: { kind: "AT_RISK_BOOKINGS" } })]) {
      const r = await handleInterpretation(db(), session.id, raw, "SIMULATOR");
      expect(r.kind).toBe("UNSUPPORTED");
    }
    expect(await balance(session.id, "p_bleach")).toBe("120");
  });

  it("answers v1.1 readiness questions read-only", async () => {
    const { session } = await newSession();
    const used = await handleInterpretation(db(), session.id, fx("consume-bleach-218"), "SIMULATOR");
    if (used.kind !== "DRAFT") throw new Error("expected draft");
    await commitDraft(db(), session.id, used.draft.draftId, key());
    const r = await handleInterpretation(db(), session.id, fx("ask-one-more"), "SIMULATOR");
    expect(r.kind === "ANSWER" && r.answer.answer).toContain("you'd be about 70 g short");
    expect(await balance(session.id, "p_bleach")).toBe("80");
  });

  it("reports live voice as unavailable until the provider keys are set", async () => {
    const saved = { gnani: process.env.GNANI_API_KEY, openRouter: process.env.OPENROUTER_API_KEY };
    delete process.env.GNANI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    try {
      const status = await getVoiceStatus();
      expect(status.live.available).toBe(false);
      expect(status.live.reason).toBe("PROVIDER_NOT_CONFIGURED");
    } finally {
      if (saved.gnani !== undefined) process.env.GNANI_API_KEY = saved.gnani;
      if (saved.openRouter !== undefined) process.env.OPENROUTER_API_KEY = saved.openRouter;
    }
  });

  it("turns golden commands into validated drafts without touching stock", async () => {
    const { session } = await newSession();
    const consume = await handleInterpretation(db(), session.id, fx("consume-service-218"), "SIMULATOR");
    expect(consume.kind).toBe("DRAFT");
    if (consume.kind !== "DRAFT") return;
    expect(consume.draft).toMatchObject({ status: "READY", totalCost: "414", source: "SIMULATOR" });
    expect(await balance(session.id, "p_mocha53")).toBe("830");

    const receive = await handleInterpretation(db(), session.id, fx("receive-two-tubes"), "SIMULATOR");
    expect(stockDraft(receive)?.lines[0].conversionText).toBe("2 tubes × 100 g = 200 g");
    const waste = await handleInterpretation(db(), session.id, fx("waste-toner-spill"), "SIMULATOR");
    expect(stockDraft(waste)?.totalCost).toBe("100");

    // Correction resolves only once the usage it corrects exists.
    const early = await handleInterpretation(db(), session.id, fx("correct-developer-218"), "SIMULATOR");
    expect(early.kind === "DRAFT" && early.draft.issues.map((i) => i.code)).toContain("CORRECTION_TARGET_NOT_FOUND");
    await commitDraft(db(), session.id, consume.draft.draftId, key());
    const corr = await handleInterpretation(db(), session.id, fx("correct-developer-218"), "SIMULATOR");
    expect(stockDraft(corr)?.correction).toMatchObject({ costBefore: "414", costAfter: "405", stockAfter: "2950" });
  });

  it("answers questions from the database", async () => {
    const { session } = await newSession();
    const r = await handleInterpretation(db(), session.id, fx("ask-what-to-order"), "SIMULATOR");
    expect(r.kind).toBe("ANSWER");
    if (r.kind !== "ANSWER") return;
    expect(r.answer.answer).toBe("Bleach powder is below its order level. You have 120 g left.");
    const left = await handleInterpretation(db(), session.id, fx("ask-mocha-left"), "SIMULATOR");
    expect(left.kind === "ANSWER" && left.answer.answer).toBe("You have 830 g of Mocha 5.3 left.");
  });

  it.each([
    ["edge-missing-product", "PRODUCT_MISSING"],
    ["edge-missing-quantity", "QUANTITY_MISSING"],
    ["edge-ambiguous-product", "PRODUCT_AMBIGUOUS"],
    ["edge-unsupported-unit", "UNIT_UNSUPPORTED"],
    ["edge-unknown-employee", "EMPLOYEE_UNKNOWN"],
    ["edge-unknown-service", "SERVICE_UNKNOWN"],
    ["edge-correction-no-target", "CORRECTION_TARGET_MISSING"],
  ])("%s needs clarification (%s) and cannot be saved", async (id, code) => {
    const { session } = await newSession();
    const r = await handleInterpretation(db(), session.id, fx(id), "SIMULATOR");
    expect(r.kind).toBe("DRAFT");
    if (r.kind !== "DRAFT") return;
    expect(r.draft.status).toBe("NEEDS_CLARIFICATION");
    expect(r.draft.issues.filter((i) => i.severity === "error").map((i) => i.code)).toContain(code);
    await expect(commitDraft(db(), session.id, r.draft.draftId, key())).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
  });

  it("explains unsupported requests", async () => {
    const { session } = await newSession();
    const r = await handleInterpretation(db(), session.id, fx("edge-unsupported-question"), "SIMULATOR");
    expect(r.kind).toBe("UNSUPPORTED");
  });
});
