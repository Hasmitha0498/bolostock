/**
 * Regenerates the spoken clips used by tests/e2e/voice-live.spec.ts with Gnani text-to-speech
 * (voice Kaveri, en-IN), as 16 kHz mono WAV with 1 s of leading and 1.5 s of trailing silence.
 *
 *   npx tsx --env-file=.env.local packages/voice/scripts/make-e2e-audio.ts
 *
 * Needs GNANI_API_KEY and ffmpeg on PATH. Existing clips are overwritten.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const OUT = path.resolve(__dirname, "../../../tests/e2e/fixtures/voice-audio");

export const CLIPS: Record<string, string> = {
  // The demo video journey.
  "01-consume-bleach-218": "Priya used forty grams of bleach powder for service two one eight.",
  "02-ready-tomorrow": "Are we ready for tomorrow?",
  "03-what-to-do": "What should I do?",
  "04-one-more-lightening": "Can we take one more lightening appointment tomorrow?",
  "05-receive-bleach-tin": "We received one tin of bleach powder.",
  "06-short-tomorrow": "What are we short of for tomorrow?",
  // The PRD golden path.
  "11-consume-mocha-developer-218": "Priya used forty grams of Mocha five point three and sixty ml of developer for service two one eight.",
  "12-correct-developer-218": "On service two one eight, change developer from sixty to fifty ml.",
  "13-receive-two-tubes": "We received two tubes of Mocha five point three.",
  "14-waste-toner": "We threw away fifty ml of toner because it spilled.",
  "15-what-to-order": "What should I order?",
  "16-mocha-left": "How much Mocha five point three is left?",
  "17-cost-this-week": "Which products cost the most this week?",
};

async function main() {
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");
  const only = process.argv.slice(2);
  const work = mkdtempSync(path.join(tmpdir(), "bolo-tts-"));
  for (const [id, text] of Object.entries(CLIPS)) {
    if (only.length && !only.includes(id)) continue;
    const res = await fetch("https://api.vachana.ai/api/v1/tts/inference", {
      method: "POST",
      headers: { "X-API-Key-ID": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        voice: "Kaveri",
        model: "timbre-v2.5",
        language: "en-IN",
        audio_config: { sample_rate: 16000, num_channels: 1, sample_width: 2, encoding: "linear_pcm", container: "wav" },
      }),
    });
    if (!res.ok) throw new Error(`${id}: text-to-speech HTTP ${res.status}`);
    const raw = path.join(work, `${id}.raw.wav`);
    writeFileSync(raw, new Uint8Array(await res.arrayBuffer()));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af", "adelay=1000,apad=pad_dur=1.5", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-bitexact", path.join(OUT, `${id}.wav`)]);
    console.log(`wrote ${id}.wav`);
  }
}

void main();
