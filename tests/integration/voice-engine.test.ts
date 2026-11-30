/**
 * Plug-in safety for Satish's voice package. A fake engine stands in for the real one,
 * so these tests run today and keep running after the real package is connected.
 * They prove the website, not the voice package, decides what is saved.
 */
import { afterAll, describe, expect, it } from "vitest";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { interpretAudioRequest, interpretTextRequest } from "@/lib/integrations/voice";
import { commitDraft } from "@/lib/ledger/commit";
import type { VoiceContextV1, VoiceEngine, VoiceInterpretationV1 } from "@/packages/contracts/voice";
import { voiceContextV1Schema } from "@/packages/contracts/voice-schema";
import { balance, closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const golden = (id: string) => VOICE_FIXTURES.find((f) => f.id === id)!.interpretation;

function fakeEngine(reply: (transcript: string, context: VoiceContextV1) => unknown, available = true): VoiceEngine & { contexts: VoiceContextV1[] } {
  const contexts: VoiceContextV1[] = [];
  return {
    contexts,
    getVoiceAvailability: () => ({ available, reason: available ? undefined : "PROVIDER_NOT_CONFIGURED", provider: "fake" }),
    interpretText: async ({ transcript, context, requestId }) => {
      contexts.push(context);
      return { ...(reply(transcript, context) as object), requestId } as VoiceInterpretationV1;
    },
    interpretAudio: async ({ context, requestId }) => {
      contexts.push(context);
      return { ...(reply("", context) as object), requestId } as VoiceInterpretationV1;
    },
  };
}

describe("voice package plug-in contract", () => {
  it("gives the engine a valid catalogue context with no prices or balances", async () => {
    const { session } = await newSession();
    const engine = fakeEngine(() => golden("consume-service-218"));
    await interpretTextRequest(db(), session.id, { transcript: "x" }, { engine });
    const ctx = engine.contexts[0];
    expect(voiceContextV1Schema.safeParse(ctx).success).toBe(true);
    expect(ctx.products.map((p) => p.id)).toContain("p_mocha53");
    expect(JSON.stringify(ctx)).not.toMatch(/unitCost|balance|price|cost/i);
  });

  it("turns a spoken entry into a draft only: stock changes after the person confirms", async () => {
    const { session } = await newSession();
    const engine = fakeEngine(() => golden("consume-service-218"));
    const r = await interpretTextRequest(db(), session.id, { transcript: "Priya used 40 grams…" }, { engine });
    expect(r.kind).toBe("DRAFT");
    if (r.kind !== "DRAFT") return;
    expect(r.draft).toMatchObject({ status: "READY", source: "VOICE", totalCost: "414" });
    expect(await balance(session.id, "p_mocha53")).toBe("830");
    await commitDraft(db(), session.id, r.draft.draftId, key());
    expect(await balance(session.id, "p_mocha53")).toBe("790");
  });

  it("answers spoken questions from the ledger", async () => {
    const { session } = await newSession();
    const engine = fakeEngine(() => golden("ask-what-to-order"));
    const r = await interpretTextRequest(db(), session.id, { transcript: "What should I order?" }, { engine });
    expect(r.kind === "ANSWER" && r.answer.answer).toBe("Bleach powder is below its order level. You have 120 g left.");
  });

  it("rejects output that breaks the contract, and nothing is saved", async () => {
    const { session } = await newSession();
    const engine = fakeEngine(() => ({ ...golden("consume-service-218"), commitNow: true }));
    await expect(interpretTextRequest(db(), session.id, { transcript: "x" }, { engine })).rejects.toMatchObject({ code: "MALFORMED_INTERPRETATION" });
    expect(await balance(session.id, "p_mocha53")).toBe("830");
  });

  it("recovers safely when the provider is missing, unavailable, crashes or is too slow", async () => {
    const { session } = await newSession();
    await expect(interpretTextRequest(db(), session.id, { transcript: "x" }, { engine: null })).rejects.toMatchObject({ code: "VOICE_UNAVAILABLE", status: 503 });
    await expect(
      interpretTextRequest(db(), session.id, { transcript: "x" }, { engine: fakeEngine(() => golden("consume-service-218"), false) }),
    ).rejects.toMatchObject({ code: "VOICE_UNAVAILABLE" });
    const crashing = fakeEngine(() => {
      throw new Error("provider 500");
    });
    await expect(interpretTextRequest(db(), session.id, { transcript: "x" }, { engine: crashing })).rejects.toMatchObject({ code: "PROVIDER_ERROR", status: 502 });
    const slow: VoiceEngine = { ...fakeEngine(() => golden("consume-service-218")), interpretText: () => new Promise(() => {}) };
    await expect(interpretTextRequest(db(), session.id, { transcript: "x" }, { engine: slow, timeoutMs: 50 })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    await expect(interpretAudioRequest(db(), session.id, { audio: new Uint8Array(), mimeType: "audio/webm" }, { engine: crashing })).rejects.toMatchObject({ code: "NO_AUDIO" });
    expect(await balance(session.id, "p_mocha53")).toBe("830");
  });
});
