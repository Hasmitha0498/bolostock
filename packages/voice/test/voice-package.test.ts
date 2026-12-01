import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../fixtures/voice/voice-fixtures.json";
import sampleContext from "../../../fixtures/voice/voice-context.sample.json";
import type { VoiceContextV1, VoiceInterpretation } from "../../contracts/voice";
import { parseAnyVoiceInterpretation } from "../../contracts/voice-schema";
import { applyGuards, hasActionWord, normaliseUnit } from "../src/guards";
import { interpretTranscript } from "../src/interpreter";
import { spokenNumbers, wasSpoken } from "../src/numbers";
import { countsAsDigits, snapProductWords } from "../src/spelling";
import { gnaniTranscribe } from "../src/providers/gnani";
import { hedged, openRouterJson } from "../src/providers/openrouter";
import { REQUEST_BUDGET_MS, getVoiceAvailability, interpretAudio, interpretText, providers } from "../src/server";
import { downsample, encodeWav, floatToPcm16, isWav } from "../src/wav";
import { compareInterpretation } from "./compare";

const context = sampleContext as VoiceContextV1;
const cases = fixtures as Array<{ id: string; expected: VoiceInterpretation }>;

/** Turns an expected interpretation back into the flat shape the language model returns. */
function asLlmProposal(v: VoiceInterpretation) {
  return {
    intent: v.intent,
    status: v.status,
    lines: v.lines.map((l) => ({ ...l, alternatives: l.alternatives ?? [] })),
    actorName: v.actorName ?? null,
    serviceReference: v.serviceReference ?? null,
    wasteReason: v.wasteReason ?? null,
    correction: v.correction ?? null,
    question: v.question ?? null,
    bookings: "bookings" in v ? (v.bookings ?? null) : null,
    cancel: "cancel" in v ? (v.cancel ?? null) : null,
    recipe: "recipe" in v && v.recipe ? { ...v.recipe, lines: v.recipe.lines.map((l) => ({ ...l, alternatives: l.alternatives ?? [] })) } : null,
    issues: v.issues.map((i) => ({ code: i.code, field: i.field ?? null, message: i.message })),
  };
}

const deps = (proposal: unknown) => ({ llm: vi.fn(async () => proposal), apiKey: "test", model: "test-model" });
const run = (transcript: string, proposal: unknown) =>
  interpretTranscript({ transcript, locale: "en-IN", context, requestId: "req-test" }, deps(proposal));

describe("audio helpers", () => {
  it("writes a valid 16 kHz mono 16-bit WAV header", () => {
    const wav = encodeWav(floatToPcm16(new Float32Array([0, 0.5, -0.5, 1])));
    const view = new DataView(wav.buffer);
    expect(isWav(wav)).toBe(true);
    expect(wav.byteLength).toBe(44 + 8);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getInt16(46, true)).toBe(16383);
  });

  it("downsamples 48 kHz to 16 kHz", () => {
    expect(downsample(new Float32Array(48_000), 48_000).length).toBe(16_000);
    expect(isWav(new Uint8Array([1, 2, 3]))).toBe(false);
  });
});

describe("spoken numbers", () => {
  it("finds digits, words and packs", () => {
    const n = spokenNumbers("Priya used forty grams and two hundred fifty ml, one and a half tubes, 1,000 sheets");
    for (const v of [40, 250, 1.5, 1000, 1]) expect(n.has(v)).toBe(true);
    expect(wasSpoken(60, "Priya used forty grams")).toBe(false);
  });

  it("keeps two numbers apart when 'and' does not follow hundred or thousand", () => {
    const text = "priya used forty grams of mocha five point three and sixty ml of developer";
    expect(wasSpoken(60, text)).toBe(true);
    expect(wasSpoken(63, text)).toBe(false);
    expect(wasSpoken(250, "two hundred and fifty ml")).toBe(true);
  });

  it("keeps a spoken list of hours apart", () => {
    const text = "add three hair-colour bookings tomorrow at eleven, two and five";
    for (const v of [11, 2, 5]) expect(wasSpoken(v, text)).toBe(true);
    expect(wasSpoken(13, text)).toBe(false);
  });

  it("normalises unit words", () => {
    expect(normaliseUnit("Grams")).toBe("g");
    expect(normaliseUnit("millilitres")).toBe("ml");
    expect(normaliseUnit("tubes")).toBe("tube");
    expect(normaliseUnit(null)).toBeNull();
  });
});

describe("interpreter with a stubbed language model", () => {
  it.each(cases.map((c) => [c.id, c.expected] as const))("keeps fixture %s exactly as expected", async (_id, expected) => {
    const got = await run(expected.transcript, asLlmProposal(expected));
    expect(compareInterpretation(got, expected)).toEqual([]);
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("drops a quantity that was never said", async () => {
    const got = await run("Priya used some Mocha 5.3", {
      ...asLlmProposal(cases[0].expected),
      lines: [{ spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 40, unit: "g", alternatives: [] }],
    });
    expect(got.status).toBe("NEEDS_CLARIFICATION");
    expect(got.lines[0].quantity).toBeNull();
    expect(got.issues.map((i) => i.code)).toContain("QUANTITY_UNCLEAR");
  });

  it("drops a product id that is not in the catalogue", async () => {
    const got = await run("Priya used 40 grams of Mocha 5.35", {
      ...asLlmProposal(cases[0].expected),
      lines: [{ spokenProduct: "Mocha 5.35", productId: "p_mocha535", quantity: 40, unit: "g", alternatives: [] }],
    });
    expect(got.status).toBe("NEEDS_CLARIFICATION");
    expect(got.lines[0].productId).toBeNull();
    expect(got.issues.map((i) => i.code)).toEqual(["PRODUCT_UNKNOWN"]);
  });

  it("filters alternatives to catalogue ids", () => {
    const got = applyGuards(
      {
        schemaVersion: "1.0",
        requestId: "r",
        transcript: "Rahul used 30 grams of the cream",
        locale: "en-IN",
        status: "READY",
        intent: "CONSUME",
        lines: [{ spokenProduct: "the cream", productId: null, quantity: 30, unit: "grams", alternatives: ["p_keratin", "p_fake", "p_gel"] }],
        issues: [],
      },
      context,
    );
    expect(got.lines[0].alternatives).toEqual(["p_keratin", "p_gel"]);
    expect(got.lines[0].unit).toBe("g");
    expect(got.status).toBe("NEEDS_CLARIFICATION");
  });

  it("returns UNSUPPORTED when the model fails or returns junk", async () => {
    const failing = { llm: vi.fn(async () => Promise.reject(new Error("boom"))), apiKey: "k", model: "m" };
    const a = await interpretTranscript({ transcript: "We got two tubes", locale: "en-IN", context, requestId: "r" }, failing);
    expect(a.status).toBe("UNSUPPORTED");
    expect(a.issues[0].code).toBe("LLM_FAILED");
    const b = await run("We got two tubes", { nonsense: true });
    expect(b.status).toBe("UNSUPPORTED");
  });

  it("does not call the model for an empty transcript", async () => {
    const d = deps({});
    const got = await interpretTranscript({ transcript: "   ", locale: "en-IN", context, requestId: "r" }, d);
    expect(got.status).toBe("UNSUPPORTED");
    expect(d.llm).not.toHaveBeenCalled();
  });
});

describe("server entry points", () => {
  const saved = { ...process.env };
  const original = { ...providers };
  beforeEach(() => {
    delete process.env.GNANI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
  });
  afterEach(() => {
    process.env = { ...saved };
    Object.assign(providers, original);
  });

  it("reports PROVIDER_NOT_CONFIGURED without keys and never throws on import", async () => {
    expect(getVoiceAvailability()).toMatchObject({ available: false, reason: "PROVIDER_NOT_CONFIGURED" });
    await expect(interpretText({ transcript: "hi", locale: "en-IN", context, requestId: "r" })).rejects.toMatchObject({ code: "PROVIDER_NOT_CONFIGURED" });
  });

  it("runs audio through speech-to-text then the interpreter", async () => {
    process.env.GNANI_API_KEY = "g";
    process.env.OPENROUTER_API_KEY = "o";
    expect(getVoiceAvailability().available).toBe(true);
    const golden = cases[1].expected;
    providers.stt = vi.fn(async () => golden.transcript);
    providers.llm = vi.fn(async () => asLlmProposal(golden));
    const wav = encodeWav(floatToPcm16(new Float32Array(1600).fill(0.2)));
    const got = await interpretAudio({ audio: wav, mimeType: "audio/wav", locale: "en-IN", context, requestId: "r" });
    expect(compareInterpretation(got, golden)).toEqual([]);
  });

  it("turns speech-to-text failures and empty audio into UNSUPPORTED with a stable code", async () => {
    process.env.GNANI_API_KEY = "g";
    process.env.OPENROUTER_API_KEY = "o";
    providers.stt = vi.fn(async () => Promise.reject(new Error("network down")));
    const wav = encodeWav(floatToPcm16(new Float32Array(1600)));
    const failed = await interpretAudio({ audio: wav, mimeType: "audio/wav", locale: "en-IN", context, requestId: "r" });
    expect(failed).toMatchObject({ status: "UNSUPPORTED", issues: [{ code: "STT_FAILED" }] });
    const empty = await interpretAudio({ audio: new Uint8Array(0), mimeType: "audio/wav", locale: "en-IN", context, requestId: "r" });
    expect(empty).toMatchObject({ status: "UNSUPPORTED", issues: [{ code: "NO_AUDIO" }] });
    providers.stt = vi.fn(async () => "");
    const silent = await interpretAudio({ audio: wav, mimeType: "audio/wav", locale: "en-IN", context, requestId: "r" });
    expect(silent.issues[0].code).toBe("NO_AUDIO");
  });

  it("rejects webm before calling Gnani", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(gnaniTranscribe(new Uint8Array(100), { apiKey: "k", locale: "en-IN", mimeType: "audio/webm;codecs=opus", requestId: "r" })).rejects.toMatchObject({
      code: "UNSUPPORTED_AUDIO_FORMAT",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("contract v1.1 readiness questions", () => {
  const ask = (transcript: string, question: Record<string, unknown>) =>
    run(transcript, {
      intent: "ASK",
      status: "READY",
      lines: [],
      actorName: null,
      serviceReference: null,
      wasteReason: null,
      correction: null,
      question: { productId: null, period: null, serviceType: null, count: null, ...question },
      issues: [],
    });

  it("normalises a misheard service type and keeps a spoken count", async () => {
    const got = await ask("Can we take two more lightning appointments tomorrow?", { kind: "SERVICE_CAPACITY", serviceType: "lightning appointments", count: 2 });
    expect(got).toMatchObject({ schemaVersion: "1.1", status: "READY", question: { kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 2 } });
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("accepts 'one more' as a count of 1 but drops a count nobody said", async () => {
    const one = await ask("Can we fit one more lightening?", { kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 1 });
    expect(one.question).toMatchObject({ count: 1 });
    const invented = await ask("Can we fit more lightening?", { kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 3 });
    expect(invented.question).toMatchObject({ count: null });
  });

  it("keeps v1.0 questions at schemaVersion 1.0 and strips readiness-only fields", async () => {
    const got = await ask("What should I order?", { kind: "LOW_STOCK", serviceType: "Lightening", count: 1 });
    expect(got.schemaVersion).toBe("1.0");
    expect(got.question).toEqual({ kind: "LOW_STOCK", productId: null, period: null });
  });

  it("only sends serviceType and count for SERVICE_CAPACITY", async () => {
    const got = await ask("Are we ready for tomorrow?", { kind: "TOMORROW_READINESS", serviceType: "Lightening", count: 1 });
    expect(got.question).toMatchObject({ kind: "TOMORROW_READINESS", serviceType: null, count: null });
  });
});

describe("contract v1.2 bookings and cancellations", () => {
  const plan = (transcript: string, extra: Record<string, unknown>) =>
    run(transcript, {
      status: "READY",
      lines: [],
      actorName: null,
      serviceReference: null,
      wasteReason: null,
      correction: null,
      question: null,
      bookings: null,
      cancel: null,
      issues: [],
      ...extra,
    });
  const at = (time: string, spokenTime: string, serviceType = "hair colour") => ({ serviceType, day: "TOMORROW", time, meridiem: null, spokenTime });

  it("books three hair-colour appointments at 11, 2 and 5 as heard", async () => {
    const got = await plan("Add three hair-colour bookings tomorrow at 11, 2 and 5", {
      intent: "BOOK",
      bookings: [at("11:00", "11"), at("02:00", "2"), at("05:00", "5")],
    });
    expect(got).toMatchObject({ schemaVersion: "1.2", status: "READY", intent: "BOOK", issues: [] });
    expect("bookings" in got && got.bookings).toEqual([
      { serviceType: "Colour service", day: "TOMORROW", time: "11:00", spokenTime: "11", meridiem: null },
      { serviceType: "Colour service", day: "TOMORROW", time: "02:00", spokenTime: "2", meridiem: null },
      { serviceType: "Colour service", day: "TOMORROW", time: "05:00", spokenTime: "5", meridiem: null },
    ]);
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("keeps hours spoken as words", async () => {
    const got = await plan("Add three hair-colour bookings tomorrow at eleven, two and five", {
      intent: "BOOK",
      bookings: [at("11:00", "eleven"), at("02:00", "two"), at("05:00", "five")],
    });
    expect(got).toMatchObject({ status: "READY", intent: "BOOK", issues: [] });
    expect("bookings" in got && got.bookings?.map((b) => b.time)).toEqual(["11:00", "02:00", "05:00"]);
  });

  it("asks for clarification when three bookings come with only two times", async () => {
    const got = await plan("add three colour bookings tomorrow at 11 and 2", { intent: "BOOK", bookings: [at("11:00", "11"), at("02:00", "2")] });
    expect(got.status).toBe("NEEDS_CLARIFICATION");
    expect(got.issues.map((i) => i.code)).toEqual(["BOOKING_COUNT_MISMATCH"]);
    // The missing third booking is listed with no time, so the review can ask for it.
    expect("bookings" in got && got.bookings?.map((b) => b.time)).toEqual(["11:00", "02:00", null]);
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("drops a time nobody said, and am or pm unless spoken", async () => {
    const invented = await plan("add three colour bookings tomorrow at 11 and 2", { intent: "BOOK", bookings: [at("11:00", "11"), at("02:00", "2"), at("05:00", "")] });
    expect(invented.status).toBe("NEEDS_CLARIFICATION");
    expect("bookings" in invented && invented.bookings?.[2].time).toBeNull();
    expect(invented.issues.map((i) => i.code)).toContain("TIME_UNCLEAR");
    const noPm = await plan("book a colour appointment tomorrow at 2", { intent: "BOOK", bookings: [{ ...at("02:00", "2"), meridiem: "PM" }] });
    expect(noPm.status).toBe("READY");
    expect("bookings" in noPm && noPm.bookings?.[0]).toMatchObject({ time: "02:00", meridiem: null });
    const converted = await plan("book a colour appointment tomorrow at 2", { intent: "BOOK", bookings: [at("14:00", "2")] });
    expect("bookings" in converted && converted.bookings?.[0].time).toBe("02:00");
  });

  it("never takes the booking count, or 'a', as a spoken time", async () => {
    const third = await plan("add three colour bookings tomorrow at 11 and 2", { intent: "BOOK", bookings: [at("11:00", "11"), at("02:00", "2"), at("03:00", "")] });
    expect(third.status).toBe("NEEDS_CLARIFICATION");
    expect("bookings" in third && third.bookings?.map((b) => b.time)).toEqual(["11:00", "02:00", null]);
    const second = await plan("Add two colour bookings tomorrow at 11", { intent: "BOOK", bookings: [at("11:00", "11"), at("02:00", "")] });
    expect(second.status).toBe("NEEDS_CLARIFICATION");
    expect("bookings" in second && second.bookings?.map((b) => b.time)).toEqual(["11:00", null]);
    const one = await plan("book a colour appointment tomorrow at 11", { intent: "BOOK", bookings: [at("01:00", "")] });
    expect(one.status).toBe("NEEDS_CLARIFICATION");
    expect("bookings" in one && one.bookings?.[0].time).toBeNull();
    // "a 2 pm appointment" is one booking at 2 pm, not two bookings.
    const pm = await plan("book a 2 pm colour appointment tomorrow", { intent: "BOOK", bookings: [{ ...at("02:00", "2 pm"), meridiem: "PM" }] });
    expect(pm).toMatchObject({ status: "READY", bookings: [{ time: "02:00", meridiem: "PM" }] });
    // A time that really was said still counts, even when it equals the count.
    const same = await plan("add three colour bookings tomorrow at 11, 2 and 3", { intent: "BOOK", bookings: [at("11:00", "11"), at("02:00", "2"), at("03:00", "3")] });
    expect(same.status).toBe("READY");
  });

  it("cancels the 2 PM appointment with the time as heard", async () => {
    const got = await plan("Cancel the 2 PM appointment", {
      intent: "CANCEL_BOOKING",
      cancel: { reference: null, time: "02:00", meridiem: "PM", serviceType: null, day: null },
    });
    expect(got).toMatchObject({ schemaVersion: "1.2", status: "READY", intent: "CANCEL_BOOKING", cancel: { time: "02:00", meridiem: "PM", reference: null } });
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
    const nothing = await plan("Cancel the appointment", { intent: "CANCEL_BOOKING", cancel: { reference: null, time: null, meridiem: null, serviceType: null, day: null } });
    expect(nothing.status).toBe("NEEDS_CLARIFICATION");
    expect(nothing.issues.map((i) => i.code)).toEqual(["CANCEL_TARGET_MISSING"]);
  });

  it("keeps stock entries and questions at their own versions", async () => {
    const got = await run(cases[0].expected.transcript, asLlmProposal(cases[0].expected));
    expect(got.schemaVersion).toBe("1.0");
    expect("bookings" in got).toBe(false);
  });
});

describe("contract v1.2 recipes", () => {
  const recipe = (transcript: string, serviceType: string, lines: unknown[], ctx: VoiceContextV1 = context) =>
    interpretTranscript(
      { transcript, locale: "en-IN", context: ctx, requestId: "req-test" },
      deps({
        intent: "SET_RECIPE",
        status: "READY",
        lines: [],
        actorName: null,
        serviceReference: null,
        wasteReason: null,
        correction: null,
        question: null,
        bookings: null,
        cancel: null,
        recipe: { serviceType, lines },
        issues: [],
      }),
    );
  const line = (spokenProduct: string, productId: string | null, quantity: number | null, unit: string | null, alternatives: string[] = []) => ({
    spokenProduct,
    productId,
    quantity,
    unit,
    alternatives,
  });

  it("sets hair colour to 60 g colour and 90 ml developer, on the salon's own service type", async () => {
    const got = await recipe("Hair colour needs 60 grams colour and 90 ml developer", "hair colour", [
      line("colour", "p_mocha53", 60, "grams"),
      line("developer", "p_developer20", 90, "ml"),
    ]);
    expect(got).toMatchObject({ schemaVersion: "1.2", status: "READY", intent: "SET_RECIPE", lines: [], issues: [] });
    expect("recipe" in got && got.recipe).toEqual({
      serviceType: "Colour service",
      lines: [
        { spokenProduct: "colour", productId: "p_mocha53", quantity: 60, unit: "g" },
        { spokenProduct: "developer", productId: "p_developer20", quantity: 90, unit: "ml" },
      ],
    });
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("drops an amount nobody said, and asks for it", async () => {
    const got = await recipe("Hair colour needs colour and 90 ml developer", "hair colour", [
      line("colour", "p_mocha53", 60, "g"),
      line("developer", "p_developer20", 90, "ml"),
    ]);
    expect(got.status).toBe("NEEDS_CLARIFICATION");
    expect("recipe" in got && got.recipe?.lines.map((l) => l.quantity)).toEqual([null, 90]);
    expect(got.issues.map((i) => [i.code, i.field])).toEqual([["QUANTITY_UNCLEAR", "recipe.lines.0.quantity"]]);
    const none = await recipe("Hair colour needs colour", "hair colour", [line("colour", "p_mocha53", null, null)]);
    expect(none.issues.map((i) => i.code)).toEqual(["QUANTITY_MISSING"]);
    const zero = await recipe("Hair colour needs 0 g colour", "hair colour", [line("colour", "p_mocha53", 0, "g")]);
    expect(zero.status).toBe("NEEDS_CLARIFICATION");
  });

  it("keeps units as spoken (normalised, never converted) and drops products outside the catalogue", async () => {
    const got = await recipe("Lightening uses 2 tubes of Mocha 5.35", "lightning", [line("Mocha 5.35", "p_mocha535", 2, "tubes")]);
    expect("recipe" in got && got.recipe).toEqual({ serviceType: "Lightening", lines: [{ spokenProduct: "Mocha 5.35", productId: null, quantity: 2, unit: "tube" }] });
    expect(got.issues.map((i) => i.code)).toEqual(["PRODUCT_UNKNOWN"]);
  });

  it("lists the shades to choose from when several colours fit", async () => {
    const shades: VoiceContextV1 = {
      ...context,
      products: [...context.products, { ...context.products.find((p) => p.id === "p_mocha53")!, id: "p_ash61", name: "Ash 6.1 hair colour", aliases: ["ash 6.1", "ash"] }],
    };
    const got = await recipe("Hair colour needs 60 g colour", "hair colour", [line("colour", null, 60, "g", ["p_mocha53", "p_ash61", "p_fake"])], shades);
    expect(got.status).toBe("NEEDS_CLARIFICATION");
    expect("recipe" in got && got.recipe?.lines[0].alternatives).toEqual(["p_mocha53", "p_ash61"]);
    expect(got.issues.map((i) => i.code)).toEqual(["PRODUCT_AMBIGUOUS"]);
  });

  it("asks when no service or no product was said", async () => {
    const got = await recipe("needs 60 g colour", "", [line("colour", "p_mocha53", 60, "g")]);
    expect(got.issues.map((i) => i.code)).toEqual(["SERVICE_TYPE_MISSING"]);
    const empty = await recipe("Hair colour needs", "hair colour", []);
    expect(empty.issues.map((i) => i.code)).toEqual(["PRODUCT_MISSING"]);
  });
});

describe("contract v1.2 undo", () => {
  const proposal = (intent: string) => ({
    intent,
    status: "READY",
    lines: [{ spokenProduct: "bleach", productId: "p_bleach", quantity: 40, unit: "g", alternatives: [] }],
    actorName: "Priya",
    serviceReference: "218",
    wasteReason: null,
    correction: null,
    question: null,
    bookings: null,
    cancel: null,
    recipe: null,
    issues: [],
  });

  it("returns a bare v1.2 UNDO for 'Undo the last stock update', keeping nothing else the model sent", async () => {
    const got = await run("Undo the last stock update", proposal("UNDO"));
    expect(got).toEqual({ schemaVersion: "1.2", requestId: "req-test", transcript: "Undo the last stock update", locale: "en-IN", status: "READY", intent: "UNDO", lines: [], issues: [] });
    expect(parseAnyVoiceInterpretation(got).ok).toBe(true);
  });

  it("never treats cancelling an appointment as an undo", async () => {
    const got = await run("Cancel the 2 PM appointment", proposal("UNDO"));
    expect(got).toMatchObject({ status: "UNSUPPORTED", intent: "UNKNOWN" });
  });
});

describe("OpenRouter hedged requests", () => {
  const opts = { hedgeAfterMs: 50, maxAttempts: 3, totalTimeoutMs: 1000 };
  const sleep = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => {
        clearTimeout(t);
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      });
    });

  it("starts a second copy when the first is slow and takes the first answer", async () => {
    const signals: AbortSignal[] = [];
    const got = await hedged(async (signal) => {
      signals.push(signal);
      const n = signals.length;
      await sleep(n === 1 ? 5000 : 10, signal);
      return n;
    }, opts);
    expect(got).toBe(2);
    expect(signals[0].aborted).toBe(true);
  });

  it("retries a fast failure and caps the whole call", async () => {
    let calls = 0;
    const got = await hedged(async () => {
      calls++;
      if (calls === 1) throw new Error("bad gateway");
      return "ok";
    }, opts);
    expect(got).toBe("ok");
    await expect(hedged((signal) => sleep(5000, signal), { ...opts, totalTimeoutMs: 200 })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
  });

  it("does not repeat a request the provider rejected as invalid", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: 401 } }), { status: 401 }));
    await expect(openRouterJson({ apiKey: "k", model: "m", system: "s", user: "u", schema: {} })).rejects.toMatchObject({ code: "LLM_FAILED" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
});

describe("request time budget", () => {
  const saved = { ...process.env };
  const original = { ...providers };
  afterEach(() => {
    process.env = { ...saved };
    Object.assign(providers, original);
    vi.useRealTimers();
  });

  it("gives the language model only the time speech-to-text left, inside the host's 20 s", async () => {
    process.env.GNANI_API_KEY = "g";
    process.env.OPENROUTER_API_KEY = "o";
    const golden = cases.find((c) => c.id === "consume-bleach-218")!.expected;
    let sttDeadline = 0;
    let llmDeadline = 0;
    const started = Date.now();
    providers.stt = vi.fn(async (_audio, options) => {
      sttDeadline = options.deadline ?? 0;
      await new Promise((r) => setTimeout(r, 300));
      return golden.transcript;
    });
    providers.llm = vi.fn(async (request) => {
      llmDeadline = request.deadline ?? 0;
      return asLlmProposal(golden);
    });
    const wav = encodeWav(floatToPcm16(new Float32Array(1600).fill(0.2)));
    await interpretAudio({ audio: wav, mimeType: "audio/wav", locale: "en-IN", context, requestId: "r" });
    expect(sttDeadline - started).toBeLessThanOrEqual(REQUEST_BUDGET_MS + 50);
    expect(REQUEST_BUDGET_MS).toBeLessThan(20_000);
    // One shared deadline: the model's time already excludes the 300 ms spent on speech-to-text.
    expect(llmDeadline).toBe(sttDeadline);
  });

  it("fails fast with PROVIDER_TIMEOUT when the budget is already spent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(openRouterJson({ apiKey: "k", model: "m", system: "s", user: "u", schema: {}, deadline: Date.now() + 200 })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    await expect(
      gnaniTranscribe(new Uint8Array(100), { apiKey: "k", locale: "en-IN", mimeType: "audio/wav", requestId: "r", deadline: Date.now() + 100 }),
    ).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("no action word", () => {
  it("does not guess used/received/wasted from a clipped sentence", async () => {
    // Seen live: the first words were cut off and the model guessed "used" for a delivery.
    const got = await run("1 tin of bleach powder.", {
      intent: "CONSUME",
      status: "READY",
      lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 1, unit: "tin", alternatives: [] }],
      actorName: null,
      serviceReference: null,
      wasteReason: null,
      correction: null,
      question: null,
      issues: [],
    });
    expect(got).toMatchObject({ status: "UNSUPPORTED", intent: "UNKNOWN", lines: [], issues: [{ code: "ACTION_MISSING" }] });
  });

  it("accepts everyday action words", () => {
    for (const s of ["Priya took 40 g bleach for 218", "got a tin of bleach", "Meera spilled 50 ml toner", "40 grams of mocha for service 218", "a new tin of bleach came in"]) {
      expect(hasActionWord(s), s).toBe(true);
    }
    expect(hasActionWord("one tin of bleach powder")).toBe(false);
  });
});

describe("snapping misheard product words", () => {
  it("fixes one-letter mishearings of product names for the model only", () => {
    expect(snapProductWords("How much moka 5.3 is left.", context)).toBe("How much mocha 5.3 is left.");
    expect(snapProductWords("Priya used 40 grams of Moca 5.3", context)).toBe("Priya used 40 grams of mocha 5.3");
    expect(snapProductWords("we spilled 50 ml of tonner", context)).toBe("we spilled 50 ml of toner");
    expect(snapProductWords("60 ml of develper for service 218", context)).toBe("60 ml of developer for service 218");
  });

  it("leaves everyday words, numbers and known words alone", () => {
    const s = "Priya used 40 grams of bleach powder for service 218. It did not fail, the colour developed.";
    expect(snapProductWords(s, context)).toBe(s);
    expect(snapProductWords("Can we take one more lightening appointment tomorrow?", context)).toBe("Can we take one more lightening appointment tomorrow?");
  });

  it("keeps the original words in the transcript the user sees", async () => {
    const got = await run("How much moka 5.3 is left.", {
      intent: "ASK", status: "READY", lines: [], actorName: null, serviceReference: null, wasteReason: null, correction: null,
      question: { kind: "CURRENT_STOCK", productId: "p_mocha53", period: null, serviceType: null, count: null }, issues: [],
    });
    expect(got.transcript).toBe("How much moka 5.3 is left.");
    expect(got.question).toMatchObject({ kind: "CURRENT_STOCK", productId: "p_mocha53" });
  });
});

describe("spelled-out appointment counts", () => {
  it("shows the model a lone count before appointments or bookings as digits", () => {
    expect(countsAsDigits("Add three air color appointments for tomorrow.")).toBe("Add 3 air color appointments for tomorrow.");
    expect(countsAsDigits("Add two lightening appointments for tomorrow.")).toBe("Add 2 lightening appointments for tomorrow.");
    expect(countsAsDigits("Three bookings tomorrow")).toBe("3 bookings tomorrow");
    expect(countsAsDigits("Can we take two more appointments?")).toBe("Can we take 2 more appointments?");
    expect(countsAsDigits("Add one hair colour appointment at 11")).toBe("Add 1 hair colour appointment at 11");
  });

  it("leaves quantities, compound numbers and other number words as said", () => {
    for (const s of [
      "Priya used two fifty grams of bleach powder",
      "We used one and a half tubes of colour",
      "Add twenty one appointments",
      "Add twenty-one appointments",
      "Add three hundred appointments",
      "Add appointments at eleven, two and five",
      "Add 3 air color appointments for tomorrow.",
      "We received one tin of bleach powder.",
    ]) expect(countsAsDigits(s)).toBe(s);
  });

  it("changes only the model's copy: the transcript shown back stays as spoken", async () => {
    let seen = "";
    const result = await interpretTranscript(
      { transcript: "Add three hair colour appointments for tomorrow.", locale: "en-IN", context, requestId: "counts" },
      {
        llm: async (req) => {
          seen = JSON.parse(req.user).sentence;
          throw new Error("stop");
        },
        apiKey: "k",
        model: "m",
      },
    );
    expect(seen).toBe("Add 3 hair colour appointments for tomorrow.");
    expect(result.transcript).toBe("Add three hair colour appointments for tomorrow.");
  });
});
