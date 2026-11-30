// Captures the 55-second product demo from the LIVE site (bolostock.vercel.app) in one fresh demo salon.
// The spoken lines are a person's recorded voice (voice/, prepared by prepare_voice.py) played into Chrome's microphone
// input; everything after it (Gnani speech-to-text, Gemini via OpenRouter, review, confirm, ledger, readiness) is the
// real production app.
// Output: video/product-demo/capture/<run>/frames/*.jpg + frames.json (epoch timestamps) + marks.json (event times).
// Usage (from the repo root): node video/product-demo/capture.mjs
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";

const BASE = "https://bolostock.vercel.app";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(HERE, "capture");
const CLIPS = path.join(HERE, "work", "voice"); // recorded voice clips, prepared by prepare_voice.py
// Chrome's screencast records at layout size, not device pixels. So the window is 2560x1440 and the page is
// zoomed 2x: the app lays out as on a 1280x720 screen but is drawn at 2560x1440, sharp after cropping to 1920x1080.
const VIEW = { width: 2560, height: 1440 };
const ZOOM = 2;

function speechSeconds(file) {
  const b = readFileSync(file);
  const byteRate = b.readUInt32LE(28);
  let o = 12;
  while (o + 8 <= b.length) {
    const id = b.toString("ascii", o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === "data") return size / byteRate;
    o += 8 + size + (size % 2);
  }
  throw new Error("no data chunk");
}

async function run(name, clip, storageState, steps) {
  const dir = path.join(OUT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, "frames"), { recursive: true });
  const args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];
  if (clip) args.push(`--use-file-for-fake-audio-capture=${path.join(CLIPS, clip)}`);
  const browser = await chromium.launch({ args });
  const context = await browser.newContext({ viewport: VIEW, storageState });
  await context.addInitScript((z) => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.zoom = String(z); }); }, ZOOM);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const frames = [];
  const marks = {};
  const mark = (k) => (marks[k] = Date.now() / 1000);
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(path.join(dir, "frames", file), Buffer.from(data, "base64"));
    frames.push({ file, t: metadata.timestamp });
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  const start = async () => {
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, maxWidth: 2560, maxHeight: 1440, everyNthFrame: 1 });
    mark("start");
  };
  let state;
  try {
    await steps({ page, context, start, mark, marks, clipSeconds: clip ? speechSeconds(path.join(CLIPS, clip)) : 0 });
    mark("end");
    await cdp.send("Page.stopScreencast");
    await page.waitForTimeout(300);
    state = await context.storageState();
  } finally {
    writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
    writeFileSync(path.join(dir, "marks.json"), JSON.stringify(marks, null, 1));
    await browser.close();
    console.log(name, frames.length, "frames", JSON.stringify(Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, +(v - marks.start).toFixed(2)]))));
  }
  return state;
}

/** A person taps again when the model stalls; so does the capture (a fresh salon each time). */
async function retry(label, fn, times = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      console.log(`${label}: attempt ${i} failed: ${String(error.message).slice(0, 160)}`);
      if (i >= times) throw error;
    }
  }
}

async function speak(page, mark, clipSeconds, label) {
  const mic = page.getByRole("button", { name: "Tap to speak" });
  await mic.waitFor({ timeout: 30_000 });
  const response = page.waitForResponse((r) => r.url().includes("/api/voice/interpret"), { timeout: 60_000 });
  await mic.click();
  mark(`${label}_mic`);
  const stop = page.getByRole("button", { name: "Stop recording" });
  await stop.waitFor({ timeout: 10_000 });
  await page.waitForTimeout(Math.round((clipSeconds - 1.2) * 1000)); // clips end with 1.5 s of silence (prepare_voice.py)
  await stop.click();
  mark(`${label}_stop`);
  const body = await (await response).json();
  mark(`${label}_result`);
  return body;
}

// Run A: dashboard -> spoken bleach entry -> review -> confirm -> saved -> Home
const stateA = await retry("a_entry", () => run("a_entry", "bleach.wav", undefined, async ({ page, start, mark, clipSeconds }) => {
  await page.goto(`${BASE}/demo`);
  await page.getByTestId("readiness-card").waitFor();
  await page.waitForTimeout(1200);
  await start();
  await page.waitForTimeout(5000);
  mark("home_before_end");
  await page.getByRole("link", { name: "Make an entry" }).first().click();
  await page.waitForURL(/\/entry$/);
  await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 });
  mark("entry_ready");
  await page.waitForTimeout(3000); // room for the narrator before Priya speaks
  const body = await speak(page, mark, clipSeconds, "bleach");
  if (body.data?.kind !== "DRAFT") throw new Error("expected a draft: " + JSON.stringify(body).slice(0, 300));
  console.log("heard:", body.data.interpretation.transcript);
  await page.waitForURL(/\/entry\/review\//);
  mark("review");
  await page.waitForTimeout(5000);
  await page.getByTestId("confirm-save").hover();
  await page.waitForTimeout(600);
  await page.getByTestId("confirm-save").click();
  mark("confirm");
  await page.getByTestId("readiness-changed-readiness-p_bleach").waitFor();
  mark("saved");
  await page.waitForTimeout(3500);
  mark("scroll_start");
  await page.getByTestId("readiness-changed-readiness-p_bleach").evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await page.waitForTimeout(1400);
  mark("saved_warning");
  await page.waitForTimeout(4000);
  await page.getByRole("link", { name: "Home" }).first().click();
  await page.getByTestId("readiness-card").waitFor();
  mark("home_after");
  await page.waitForTimeout(5500);
}));

// Run B: "What should I do?" spoken on Make an entry
const stateB = await retry("b_ask", () => run("b_ask", "what-to-do.wav", stateA, async ({ page, start, mark, clipSeconds }) => {
  await page.goto(`${BASE}/entry`);
  await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await start();
  await page.waitForTimeout(1800);
  const body = await speak(page, mark, clipSeconds, "ask");
  if (body.data?.kind !== "ANSWER") throw new Error("expected an answer: " + JSON.stringify(body).slice(0, 300));
  console.log("heard:", body.data.interpretation.transcript, "| answer:", body.data.answer.title);
  await page.getByText(body.data.answer.title).first().waitFor();
  mark("answer");
  await page.waitForTimeout(2500);
  await page.getByText(body.data.answer.title).first().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  mark("answer_scrolled");
  await page.waitForTimeout(6000);
}));

// Run C: Tomorrow's plan -> what-if (one more lightening appointment), nothing booked
await run("c_whatif", null, stateB, async ({ page, start, mark }) => {
  await page.goto(`${BASE}/plan`);
  await page.getByTestId("what-if").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await start();
  await page.waitForTimeout(2500);
  await page.getByTestId("what-if").click();
  mark("whatif_click");
  await page.getByTestId("what-if-result").waitFor();
  await page.getByTestId("what-if-result").scrollIntoViewIfNeeded();
  mark("whatif_result");
  await page.waitForTimeout(6000);
  const res = await page.request.get(`${BASE}/api/products`);
  const bleach = (await res.json()).data.products.find((p) => p.code === "p_bleach");
  console.log("bleach after what-if:", bleach.balance);
});
