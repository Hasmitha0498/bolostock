import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../fixtures/voice/voice-fixtures.json";
import sampleContext from "../../../fixtures/voice/voice-context.sample.json";
import type { VoiceContextV1, VoiceInterpretationV1 } from "../../contracts/voice";
import { parseVoiceInterpretation } from "../../contracts/voice-schema";
import { applyGuards, normaliseUnit } from "../src/guards";
import { interpretTranscript } from "../src/interpreter";
import { spokenNumbers, wasSpoken } from "../src/numbers";
import { gnaniTranscribe } from "../src/providers/gnani";
import { getVoiceAvailability, interpretAudio, interpretText, providers } from "../src/server";
import { downsample, encodeWav, floatToPcm16, isWav } from "../src/wav";
import { compareInterpretation } from "./compare";

const context = sampleContext as VoiceContextV1;
const cases = fixtures as Array<{ id: string; expected: VoiceInterpretationV1 }>;

/** Turns an expected interpretation back into the flat shape the language model returns. */
function asLlmProposal(v: VoiceInterpretationV1) {
  return {
    intent: v.intent,
    status: v.status,
    lines: v.lines.map((l) => ({ ...l, alternatives: l.alternatives ?? [] })),
    actorName: v.actorName ?? null,
    serviceReference: v.serviceReference ?? null,
    wasteReason: v.wasteReason ?? null,
    correction: v.correction ?? null,
    question: v.question ?? null,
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
    expect(parseVoiceInterpretation(got).ok).toBe(true);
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
