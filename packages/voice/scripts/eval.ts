/**
 * Live accuracy check: runs every transcript in fixtures/voice/voice-fixtures.json
 * (plus extra natural rewordings) through the real language model and compares
 * the result with the expected interpretation.
 *
 *   npx tsx --env-file=.env.local packages/voice/scripts/eval.ts
 *
 * Needs OPENROUTER_API_KEY. Prints one line per case and a final score.
 */
import fixtures from "../../../fixtures/voice/voice-fixtures.json";
import context from "../../../fixtures/voice/voice-context.sample.json";
import type { VoiceContextV1, VoiceInterpretationV1 } from "../../contracts/voice";
import { readConfig } from "../src/config";
import { interpretTranscript } from "../src/interpreter";
import { openRouterJson } from "../src/providers/openrouter";
import { compareInterpretation } from "../test/compare";
import { REWORDINGS } from "../test/rewordings";

async function main() {
  const config = readConfig();
  if (!config.openRouterKey) throw new Error("OPENROUTER_API_KEY is not set");
  const cases = [
    ...(fixtures as Array<{ id: string; expected: VoiceInterpretationV1 }>).map((f) => ({ id: f.id, transcript: f.expected.transcript, expected: f.expected })),
    ...REWORDINGS.map((r) => ({ id: r.id, transcript: r.transcript, expected: r.expected as VoiceInterpretationV1 })),
  ];
  let passed = 0;
  const started = Date.now();
  for (const c of cases) {
    const t0 = Date.now();
    const got = await interpretTranscript(
      { transcript: c.transcript, locale: "en-IN", context: context as VoiceContextV1, requestId: `eval-${c.id}` },
      { llm: openRouterJson, apiKey: config.openRouterKey, model: config.llmModel },
    );
    const diffs = compareInterpretation(got, c.expected);
    if (diffs.length === 0) passed++;
    console.log(`${diffs.length ? "FAIL" : "ok  "} ${String(Date.now() - t0).padStart(5)} ms  ${c.id}`);
    for (const d of diffs) console.log(`        ${d}`);
  }
  console.log(`\n${passed}/${cases.length} passed with ${config.llmModel} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  if (passed !== cases.length) process.exitCode = 1;
}

void main();
