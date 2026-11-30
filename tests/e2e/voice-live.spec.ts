/**
 * Live voice journey: the demo video's six sentences, spoken into the real entry
 * screen through Chromium's fake microphone, then real Gnani speech-to-text, the
 * OpenRouter interpreter, the host's review, confirm and ledger.
 *
 * Opt-in because it needs real keys and costs a few paise:
 *   npm run test:e2e:voice      (reads GNANI_API_KEY and OPENROUTER_API_KEY from .env.local)
 * Skipped in the default run and in CI, which have no keys.
 *
 * The clips in fixtures/voice-audio are Gnani TTS (voice Kaveri, en-IN, 16 kHz WAV)
 * with 1 s of leading and 1.5 s of trailing silence, so starting the recorder never
 * clips the first word and the looping fake microphone never repeats one.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect, test, type BrowserContext } from "@playwright/test";

const LIVE = process.env.E2E_LIVE_VOICE === "1";
const AUDIO = path.join(__dirname, "fixtures", "voice-audio");
const TRAILING_SILENCE_S = 1.5;

/** Seconds of speech in a 16 kHz mono 16-bit WAV, without the padded silence. */
function speechSeconds(file: string): number {
  const bytes = readFileSync(file);
  const byteRate = bytes.readUInt32LE(28);
  // Walk the RIFF chunks: encoders may put LIST or other chunks before "data".
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (id === "data") return size / byteRate - TRAILING_SILENCE_S;
    offset += 8 + size + (size % 2);
  }
  throw new Error(`${file}: no data chunk`);
}

type Step = {
  clip: string;
  expectKind: "DRAFT" | "ANSWER";
  /** For answers: text the answer must contain. */
  answerIncludes?: string;
  /** For drafts: confirm, then expect this bleach balance (grams). */
  bleachAfter?: string;
};

const STEPS: Step[] = [
  { clip: "01-consume-bleach-218.wav", expectKind: "DRAFT", bleachAfter: "80" },
  { clip: "02-ready-tomorrow.wav", expectKind: "ANSWER", answerIncludes: "20 g short" },
  { clip: "03-what-to-do.wav", expectKind: "ANSWER", answerIncludes: "20 g short" },
  { clip: "04-one-more-lightening.wav", expectKind: "ANSWER", answerIncludes: "70 g short" },
  { clip: "05-receive-bleach-tin.wav", expectKind: "DRAFT", bleachAfter: "580" },
  { clip: "06-short-tomorrow.wav", expectKind: "ANSWER", answerIncludes: "Nothing looks short" },
];

test.describe("live voice: the demo video journey", () => {
  test.skip(!LIVE, "Needs real voice keys: run `npm run test:e2e:voice`.");
  test.setTimeout(240_000);

  test("six spoken sentences change stock and answer tomorrow's questions", async ({ baseURL }) => {
    let storageState: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;

    const bleach = async (context: BrowserContext) => {
      const res = await context.request.get("/api/products");
      const json = await res.json();
      return json.data.products.find((p: { code: string }) => p.code === "p_bleach").balance as string;
    };

    for (const step of STEPS) {
      const file = path.join(AUDIO, step.clip);
      // Each clip needs its own fake-microphone file, so each step is a new browser
      // that carries the same demo-session cookie forward.
      const browser = await chromium.launch({
        args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${file}`],
      });
      const context = await browser.newContext({ baseURL, storageState });
      const page = await context.newPage();
      try {
        await page.goto("/entry");
        const mic = page.getByRole("button", { name: "Tap to speak" });
        await expect(mic, `${step.clip}: voice should be live`).toBeVisible({ timeout: 30_000 });
        if (step.clip.startsWith("01")) expect(await bleach(context)).toBe("120");

        const response = page.waitForResponse((r) => r.url().includes("/api/voice/interpret"), { timeout: 60_000 });
        await mic.click();
        const stop = page.getByRole("button", { name: "Stop recording" });
        await expect(stop).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(Math.round((speechSeconds(file) + 1) * 1000));
        await stop.click();

        const body = await (await response).json();
        expect(body.ok, `${step.clip}: ${JSON.stringify(body.error ?? null)}`).toBe(true);
        expect(body.data.kind, `${step.clip}: heard "${body.data.interpretation?.transcript}", issues ${JSON.stringify(body.data.interpretation?.issues ?? [])}`).toBe(step.expectKind);

        if (step.expectKind === "ANSWER") {
          const answer = `${body.data.answer.title} ${body.data.answer.answer}`;
          expect(answer).toContain(step.answerIncludes!);
          await expect(page.getByText(step.answerIncludes!).first()).toBeVisible();
        } else {
          await page.waitForURL(/\/entry\/review\//);
          await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
          await expect(page.getByText("Heard by voice")).toBeVisible();
          // A draft that needs checking keeps Confirm disabled: fail clearly instead of waiting.
          await expect(page.getByTestId("confirm-save"), `${step.clip}: heard "${body.data.interpretation?.transcript}"`).toBeEnabled({ timeout: 10_000 });
          await page.getByTestId("confirm-save").click();
          await expect(page.getByRole("heading", { name: "Saved. Your stock is updated." })).toBeVisible();
          await expect(page.getByText("By voice, checked and confirmed")).toBeVisible();
          expect(await bleach(context)).toBe(step.bleachAfter);
        }
        storageState = await context.storageState();
      } finally {
        await browser.close();
      }
    }
  });
});
