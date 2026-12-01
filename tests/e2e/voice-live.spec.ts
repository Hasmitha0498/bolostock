/**
 * Live voice journeys: sentences spoken into the real entry screen through
 * Chromium's fake microphone, then real Gnani speech-to-text, the OpenRouter
 * interpreter, and the host's review, confirm, ledger and answers.
 *
 *   1. The demo video: bleach for service 218, tomorrow's readiness, a what-if, a delivery.
 *   2. The PRD golden path: Mocha + developer for service 218 (₹414), a correction (₹405),
 *      two tubes received (990 g), a toner spill (₹100) and three stock questions.
 *   3. The handover acceptance test (section 7): a recipe, three bookings, bleach used, readiness,
 *      at-risk bookings, a cancellation, a delivery, an undo and "what changed today".
 *
 * Opt-in because it needs real keys and costs a few paise:
 *   npm run test:e2e:voice      (reads GNANI_API_KEY and OPENROUTER_API_KEY from .env.local)
 * Skipped in the default run and in CI, which have no keys.
 *
 * Clips in fixtures/voice-audio come from packages/voice/scripts/make-e2e-audio.ts: Gnani TTS
 * (voice Kaveri, en-IN, 16 kHz WAV) with 1 s of leading and 1.5 s of trailing silence, so
 * starting the recorder never clips the first word and the looping fake microphone never repeats one.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

const LIVE = process.env.E2E_LIVE_VOICE === "1";
const AUDIO = path.join(__dirname, "fixtures", "voice-audio");
const TRAILING_SILENCE_S = 1.5;

/** Seconds of audio before the trailing silence in a 16 kHz mono 16-bit WAV. */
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
  kind: "DRAFT" | "ANSWER";
  /** ANSWER: the answer title + text must match. */
  answer?: RegExp;
  /** DRAFT: text the review screen must show before confirming (e.g. the cost). */
  review?: string[];
  /** DRAFT: text the saved screen must show after confirming. */
  saved?: string[];
  /** DRAFT: the saved screen's heading, when it is not a stock update. */
  savedTitle?: string;
  /** Recorded balances (product code -> base-unit amount) after this step. */
  balances?: Record<string, string>;
  /** Things to do cards (ids like "order-p_mocha53") that must be shown, or not, after this step. */
  todo?: { shown?: string[]; hidden?: string[] };
  /** Stored values to check through the API after this step; gets the interpret response too. */
  check?: (api: APIRequestContext, body: InterpretBody) => Promise<void>;
};

type InterpretBody = { data: { answer?: { answer: string; evidence: Array<{ label: string }> } } };

const VIDEO: Step[] = [
  { clip: "01-consume-bleach-218", kind: "DRAFT", review: ["₹112"], saved: ["80 g", "about 20 g short"], balances: { p_bleach: "80" } },
  { clip: "02-ready-tomorrow", kind: "ANSWER", answer: /20 g short/ },
  { clip: "03-what-to-do", kind: "ANSWER", answer: /What to do next/ },
  { clip: "04-one-more-lightening", kind: "ANSWER", answer: /150 g[\s\S]*70 g short[\s\S]*nothing has been booked/, balances: { p_bleach: "80" } },
  { clip: "05-receive-bleach-tin", kind: "DRAFT", review: ["1 tin × 500 g = 500 g"], saved: ["580 g", "covered again"], balances: { p_bleach: "580" } },
  { clip: "06-short-tomorrow", kind: "ANSWER", answer: /Nothing looks short/ },
];

const PRD: Step[] = [
  {
    clip: "11-consume-mocha-developer-218",
    kind: "DRAFT",
    review: ["₹414", "Mocha 5.3", "Developer 20 vol"],
    saved: ["790 g"],
    balances: { p_mocha53: "790", p_developer20: "2940" },
    // PRD 7.1: 70 g a day x 10 days + 100 g = 800 g order level; 790 g is below it.
    todo: { shown: ["order-p_mocha53"] },
  },
  { clip: "12-correct-developer-218", kind: "DRAFT", review: ["₹405"], balances: { p_mocha53: "790", p_developer20: "2950" } },
  { clip: "13-receive-two-tubes", kind: "DRAFT", review: ["200 g"], saved: ["990 g"], balances: { p_mocha53: "990" }, todo: { hidden: ["order-p_mocha53"] } },
  { clip: "14-waste-toner", kind: "DRAFT", review: ["₹100"], balances: { p_toner: "200" } },
  { clip: "15-what-to-order", kind: "ANSWER", answer: /bleach/i },
  { clip: "16-mocha-left", kind: "ANSWER", answer: /990 g/ },
  { clip: "17-cost-this-week", kind: "ANSWER", answer: /mocha/i },
];

type Readiness = {
  date: string;
  status: string;
  bookings: Array<{ reference: string; serviceType: string; scheduledAt: string }>;
  lines: Array<{ productCode: string; required: string; shortage: string; needs: Array<{ serviceType: string; appointments: number; perAppointment: string }> }>;
};

async function readiness(api: APIRequestContext): Promise<Readiness> {
  return (await (await api.get("/api/readiness")).json()).data;
}

/** Tomorrow's booked start times for a service type, as salon-time "HH:MM" on readiness's own date. */
function startTimes(r: Readiness, serviceType: string): string[] {
  return r.bookings
    .filter((b) => b.serviceType === serviceType)
    .map((b) => {
      const local = new Date(new Date(b.scheduledAt).getTime() + 5.5 * 60 * 60 * 1000).toISOString();
      expect(local.slice(0, 10), `${serviceType} ${b.reference} is tomorrow`).toBe(r.date);
      return local.slice(11, 16);
    });
}

const line = (r: Readiness, code: string) => r.lines.find((l) => l.productCode === code);

async function planActivity(api: APIRequestContext): Promise<Array<{ kind: string; planKind?: string; title: string }>> {
  return (await (await api.get("/api/activity?limit=20")).json()).data.items;
}

/** Bookings are made for tomorrow, so the journey holds at any time of day. */
const ACCEPTANCE: Step[] = [
  {
    clip: "21-recipe-hair-colour",
    kind: "DRAFT",
    review: ["Colour service", "60 g", "90 ml"],
    savedTitle: "Saved. Your plan is updated.",
    check: async (api) => {
      const items = await planActivity(api);
      expect(items[0]).toMatchObject({ kind: "PLAN", planKind: "RECIPE" });
      expect(items[0].title).toMatch(/Colour service recipe: .*60 g.*90 ml/);
    },
  },
  {
    clip: "22-book-three-colour",
    kind: "DRAFT",
    review: ["11:00 AM", "2:00 PM", "5:00 PM"],
    savedTitle: "Saved. Your plan is updated.",
    saved: ["3 appointments booked."],
    check: async (api) => {
      const r = await readiness(api);
      expect(startTimes(r, "Colour service")).toEqual(["11:00", "14:00", "17:00"]);
      expect(startTimes(r, "Lightening")).toEqual(["11:00", "15:00"]);
      // The recipe just set, times three appointments.
      expect(line(r, "p_mocha53")?.needs).toContainEqual({ serviceType: "Colour service", appointments: 3, perAppointment: "60" });
      expect(line(r, "p_mocha53")?.required).toBe("180");
      expect(line(r, "p_developer20")?.required).toBe("470");
    },
  },
  // The seed covers tomorrow's lightening with 20 g of bleach to spare; recorded usage makes it short,
  // so readiness and the at-risk answer have bookings to name.
  { clip: "01-consume-bleach-218", kind: "DRAFT", review: ["₹112"], balances: { p_bleach: "80" } },
  {
    clip: "23-ready-tomorrow-bookings",
    kind: "ANSWER",
    answer: /20 g short/,
    check: async (api) => {
      const r = await readiness(api);
      expect(r.status).toBe("AT_RISK");
      expect(line(r, "p_bleach")).toMatchObject({ required: "100", shortage: "20" });
    },
  },
  {
    clip: "24-at-risk-tomorrow",
    kind: "ANSWER",
    answer: /2 bookings tomorrow are at risk: Lightening at 11:00 AM \(service 219\) and Lightening at 3:00 PM \(service 220\)\. Bleach powder is about 20 g short/,
  },
  {
    clip: "25-cancel-2pm",
    kind: "DRAFT",
    review: ["2:00 PM", "Colour service"],
    savedTitle: "Saved. Your plan is updated.",
    saved: ["1 appointment cancelled. Stock didn't change."],
    balances: { p_mocha53: "830", p_developer20: "3000", p_bleach: "80" },
    check: async (api) => {
      const r = await readiness(api);
      expect(startTimes(r, "Colour service")).toEqual(["11:00", "17:00"]);
      expect(line(r, "p_mocha53")?.required).toBe("120");
      expect(line(r, "p_developer20")?.required).toBe("380");
      const items = await planActivity(api);
      expect(items[0]).toMatchObject({ kind: "PLAN", planKind: "CANCEL" });
      expect(items[0].title).toMatch(/^Cancelled Colour service at 2:00 PM tomorrow/);
    },
  },
  {
    clip: "26-receive-developer-litres",
    kind: "DRAFT",
    review: ["Developer 20 vol"],
    balances: { p_developer20: "5000" },
  },
  {
    clip: "27-undo-last",
    kind: "DRAFT",
    review: ["Developer 20 vol"],
    balances: { p_developer20: "3000", p_mocha53: "830", p_bleach: "80" },
    check: async (api) => {
      const items = await planActivity(api);
      expect(items[0]).toMatchObject({ kind: "STOCK", type: "REVERSE" });
    },
  },
  {
    clip: "28-what-changed-today",
    kind: "ANSWER",
    answer: /3 stock entries and 5 plan changes today/,
    check: async (api, body) => {
      // The answer shows the six newest; the full list is on the activity page.
      const shown = body.data.answer!.evidence.map((e) => e.label).join("\n");
      expect(shown).toMatch(/Undo of/);
      expect(shown).toMatch(/Cancelled Colour service at 2:00 PM tomorrow/);
      const all = (await planActivity(api)).map((i) => i.title).join("\n");
      for (const text of [/Booked Colour service at 11:00 AM tomorrow/, /Booked Colour service at 2:00 PM tomorrow/, /Booked Colour service at 5:00 PM tomorrow/, /Colour service recipe/]) {
        expect(all).toMatch(text);
      }
    },
  },
];

/** Opens Things to do and checks which cards are shown. */
async function checkTodo(page: Page, label: string, todo: NonNullable<Step["todo"]>) {
  await page.goto("/todo");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  for (const id of todo.shown ?? []) await expect(page.getByTestId(`card-${id}`), `${label}: Things to do shows ${id}`).toBeVisible();
  for (const id of todo.hidden ?? []) await expect(page.getByTestId(`card-${id}`), `${label}: Things to do no longer shows ${id}`).toHaveCount(0);
}

async function balances(context: BrowserContext): Promise<Record<string, string>> {
  const res = await context.request.get("/api/products");
  const json = await res.json();
  return Object.fromEntries(json.data.products.map((p: { code: string; balance: string }) => [p.code, p.balance]));
}

/** Speaks each clip into /entry in one demo session, checking every answer, draft, confirmation and balance. */
async function speakJourney(baseURL: string | undefined, steps: Step[], start: Record<string, string>, startTodo?: NonNullable<Step["todo"]>) {
  let storageState: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  for (const [index, step] of steps.entries()) {
    const file = path.join(AUDIO, `${step.clip}.wav`);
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
      if (index === 0) {
        expect(await balances(context)).toMatchObject(start);
        if (startTodo) {
          await checkTodo(page, "before any entry", startTodo);
          await page.goto("/entry");
          await expect(mic).toBeVisible({ timeout: 30_000 });
        }
      }

      const speak = async () => {
        const response = page.waitForResponse((r) => r.url().includes("/api/voice/interpret"), { timeout: 60_000 });
        await mic.click();
        const stop = page.getByRole("button", { name: "Stop recording" });
        await expect(stop).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(Math.round((speechSeconds(file) + 1) * 1000));
        await stop.click();
        return (await response).json();
      };
      let body = await speak();
      // A slow model call ends as "please try again" with PROVIDER_TIMEOUT. A person would
      // tap again, so the test does too, once. Any other mismatch fails straight away.
      if (body.data?.kind === "UNSUPPORTED" && body.data.interpretation?.issues?.[0]?.code === "PROVIDER_TIMEOUT") {
        await page.goto("/entry");
        await expect(mic).toBeVisible({ timeout: 30_000 });
        body = await speak();
      }
      const heard = `${step.clip}: heard "${body.data?.interpretation?.transcript}", issues ${JSON.stringify(body.data?.interpretation?.issues ?? [])}`;
      expect(body.ok, `${step.clip}: ${JSON.stringify(body.error ?? null)}`).toBe(true);
      expect(body.data.kind, heard).toBe(step.kind);

      if (step.kind === "ANSWER") {
        expect(`${body.data.answer.title} ${body.data.answer.answer}`, heard).toMatch(step.answer!);
        await expect(page.getByText(body.data.answer.title).first()).toBeVisible();
      } else {
        await page.waitForURL(/\/entry\/review\//);
        await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
        await expect(page.getByText("Heard by voice")).toBeVisible();
        for (const text of step.review ?? []) await expect(page.getByText(text).first(), `${heard}: review shows ${text}`).toBeVisible();
        // A draft that needs checking keeps Confirm disabled: fail clearly instead of waiting.
        await expect(page.getByTestId("confirm-save"), heard).toBeEnabled({ timeout: 10_000 });
        await page.getByTestId("confirm-save").click();
        await expect(page.getByRole("heading", { name: step.savedTitle ?? "Saved. Your stock is updated." })).toBeVisible();
        await expect(page.getByText("By voice, checked and confirmed")).toBeVisible();
        for (const text of step.saved ?? []) await expect(page.getByText(text).first(), `${step.clip}: saved screen shows ${text}`).toBeVisible();
      }
      if (step.balances) expect(await balances(context), step.clip).toMatchObject(step.balances);
      if (step.todo) await checkTodo(page, step.clip, step.todo);
      if (step.check) await step.check(context.request, body);
      storageState = await context.storageState();
    } finally {
      await browser.close();
    }
  }
}

test.describe("live voice journeys", () => {
  test.skip(!LIVE, "Needs real voice keys: run `npm run test:e2e:voice`.");
  test.setTimeout(300_000);

  test("the demo video: bleach used, tomorrow checked, one more booking, a tin arrives", async ({ baseURL }) => {
    await speakJourney(baseURL, VIDEO, { p_bleach: "120" });
  });

  test("the PRD golden path: use, correct, receive, waste, then ask", async ({ baseURL }) => {
    await speakJourney(baseURL, PRD, { p_mocha53: "830", p_developer20: "3000", p_toner: "250" }, { hidden: ["order-p_mocha53"] });
  });

  test("handover acceptance: recipe, bookings, readiness, at risk, cancel, receive, undo, what changed", async ({ baseURL }) => {
    test.setTimeout(480_000);
    await speakJourney(baseURL, ACCEPTANCE, { p_mocha53: "830", p_developer20: "3000", p_bleach: "120" });
  });
});
