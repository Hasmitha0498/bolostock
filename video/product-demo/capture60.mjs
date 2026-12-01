// Captures the new 60-second demo from the LIVE site in one fresh demo salon.
// Every command is Hasmitha's own recording (voice/, prepared by prepare_voice.py) played into Chrome's microphone
// input, so Gnani speech-to-text and the rest of the real app process it as if she spoke into the laptop.
// Runs (state carries over): r_book (skip with CAPTURE_BOOK=0), r_ready, r_used, r_order.
// Output: capture/<run>/frames/*.jpg + frames.json + marks.json, as capture.mjs.
// Usage (repo root): node video/product-demo/capture60.mjs
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BOLO_URL ?? "https://bolostock.vercel.app";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(HERE, "capture");
const CLIPS = path.join(HERE, "work", "voice");
const VIEW = { width: 2560, height: 1440 };
const ZOOM = 2;

function speechSeconds(file) {
  const b = readFileSync(file); const byteRate = b.readUInt32LE(28); let o = 12;
  while (o + 8 <= b.length) { const id = b.toString("ascii", o, o + 4), size = b.readUInt32LE(o + 4); if (id === "data") return size / byteRate; o += 8 + size + (size % 2); }
  throw new Error("no data chunk");
}

async function run(name, clip, storageState, steps) {
  const dir = path.join(OUT, name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(path.join(dir, "frames"), { recursive: true });
  const args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];
  if (clip) args.push(`--use-file-for-fake-audio-capture=${path.join(CLIPS, clip)}`);
  const browser = await chromium.launch({ args });
  const context = await browser.newContext({ viewport: VIEW, storageState });
  await context.addInitScript((z) => { document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.zoom = String(z); }); }, ZOOM);
  const page = await context.newPage(); const cdp = await context.newCDPSession(page);
  const frames = [], marks = {}; const mark = (k) => (marks[k] = Date.now() / 1000);
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const file = `f${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(path.join(dir, "frames", file), Buffer.from(data, "base64")); frames.push({ file, t: metadata.timestamp });
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  const start = async () => { await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, maxWidth: 2560, maxHeight: 1440, everyNthFrame: 1 }); mark("start"); };
  let state;
  try {
    await steps({ page, start, mark, clipSeconds: clip ? speechSeconds(path.join(CLIPS, clip)) : 0 });
    mark("end"); await cdp.send("Page.stopScreencast"); await page.waitForTimeout(300); state = await context.storageState();
  } finally {
    writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames)); writeFileSync(path.join(dir, "marks.json"), JSON.stringify(marks, null, 1));
    await browser.close();
    console.log(name, frames.length, "frames", JSON.stringify(Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, +(v - marks.start).toFixed(2)]))));
  }
  return state;
}

async function retry(label, fn, times = 4) {
  for (let i = 1; ; i++) { try { return await fn(); } catch (e) { console.log(`${label}: attempt ${i} failed: ${String(e.message).slice(0, 200)}`); if (i >= times) throw e; } }
}

async function speak(page, mark, clipSeconds, label) {
  const mic = page.getByRole("button", { name: "Tap to speak" });
  await mic.waitFor({ timeout: 30_000 });
  const response = page.waitForResponse((r) => r.url().includes("/api/voice/interpret"), { timeout: 60_000 });
  await mic.click(); mark(`${label}_mic`);
  const stop = page.getByRole("button", { name: "Stop recording" });
  await stop.waitFor({ timeout: 10_000 });
  await page.waitForTimeout(Math.round((clipSeconds - 1.2) * 1000));
  await stop.click(); mark(`${label}_stop`);
  const body = await (await response).json(); mark(`${label}_result`);
  console.log(`${label} heard:`, body.data?.interpretation?.transcript, "|", body.data?.kind, body.data?.interpretation?.intent);
  return body;
}

const heard = {};
let state;

// Fresh salon: reset once, keep the session cookie for every run.
state = await run("r_reset", null, undefined, async ({ page }) => { await page.goto(`${BASE}/demo`); await page.request.post(`${BASE}/api/demo/reset`); });

if (process.env.CAPTURE_BOOK !== "0") {
  state = await retry("r_book", () => run("r_book", "book.wav", state, async ({ page, start, mark, clipSeconds }) => {
    await page.goto(`${BASE}/entry`); await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(800); await start(); await page.waitForTimeout(1500);
    const body = await speak(page, mark, clipSeconds, "book");
    if (body.data?.kind !== "DRAFT" || body.data?.interpretation?.intent !== "BOOK") throw new Error("booking not understood: " + JSON.stringify(body).slice(0, 300));
    heard.book = body.data.interpretation.transcript;
    await page.waitForURL(/\/entry\/review\//); mark("book_review"); await page.waitForTimeout(2200);
    // Her sentence has no times, so the review asks for one per booking. The app never invents times: pick them on screen.
    for (const [i, label] of ["11:00 AM", "2:00 PM", "5:00 PM"].entries()) {
      const sel = page.getByTestId(`choose-time-${i}`);
      await sel.scrollIntoViewIfNeeded(); await sel.hover(); await page.waitForTimeout(350);
      await sel.selectOption({ label }); mark(`book_time${i}`); await page.waitForTimeout(650);
    }
    await page.getByTestId("use-times").click(); mark("book_use_times");
    await page.getByTestId("confirm-save").waitFor(); await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector('[data-testid="confirm-save"]')?.disabled, null, { timeout: 20_000 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await page.waitForTimeout(1600); mark("book_ready");
    await page.getByTestId("confirm-save").scrollIntoViewIfNeeded(); await page.getByTestId("confirm-save").hover(); await page.waitForTimeout(400);
    await page.getByTestId("confirm-save").click(); mark("book_confirm");
    await page.waitForURL((u) => !/\/entry\/review\//.test(u.pathname), { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800); mark("book_saved"); await page.waitForTimeout(4000);
  }));
}

// Readiness question
state = await retry("r_ready", () => run("r_ready", "ready.wav", state, async ({ page, start, mark, clipSeconds }) => {
  await page.goto(`${BASE}/demo`); await page.getByTestId("readiness-card").waitFor(); await page.waitForTimeout(1000);
  await start(); await page.waitForTimeout(4500); mark("home_end");
  await page.getByRole("link", { name: "Make an entry" }).first().click(); await page.waitForURL(/\/entry$/);
  await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 }); mark("entry_ready");
  await page.waitForTimeout(2500);
  const body = await speak(page, mark, clipSeconds, "ready");
  if (body.data?.kind !== "ANSWER") throw new Error("expected an answer: " + JSON.stringify(body).slice(0, 300));
  heard.ready = body.data.interpretation.transcript;
  await page.getByText(body.data.answer.title).first().waitFor(); mark("ready_answer");
  await page.waitForTimeout(1500);
  await page.getByText(body.data.answer.title).first().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  mark("ready_scrolled"); await page.waitForTimeout(5500);
}));

// Usage entry -> review -> confirm -> saved -> readiness changes
state = await retry("r_used", () => run("r_used", "used.wav", state, async ({ page, start, mark, clipSeconds }) => {
  await page.goto(`${BASE}/entry`); await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800); await start(); await page.waitForTimeout(1500);
  const body = await speak(page, mark, clipSeconds, "used");
  if (body.data?.kind !== "DRAFT") throw new Error("expected a draft: " + JSON.stringify(body).slice(0, 300));
  heard.used = body.data.interpretation.transcript;
  await page.waitForURL(/\/entry\/review\//); mark("review"); await page.waitForTimeout(4500);
  await page.getByTestId("confirm-save").hover(); await page.waitForTimeout(500);
  await page.getByTestId("confirm-save").click(); mark("confirm");
  await page.getByTestId("readiness-changed-readiness-p_bleach").waitFor(); mark("saved");
  await page.waitForTimeout(3200);
  await page.getByTestId("readiness-changed-readiness-p_bleach").evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await page.waitForTimeout(1300); mark("saved_warning"); await page.waitForTimeout(4000);
  await page.getByRole("link", { name: "Home" }).first().click(); await page.getByTestId("readiness-card").waitFor(); mark("home_after");
  await page.waitForTimeout(5000);
}));

// What should I order?
state = await retry("r_order", () => run("r_order", "order.wav", state, async ({ page, start, mark, clipSeconds }) => {
  await page.goto(`${BASE}/entry`); await page.getByRole("button", { name: "Tap to speak" }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800); await start(); await page.waitForTimeout(1500);
  const body = await speak(page, mark, clipSeconds, "order");
  if (body.data?.kind !== "ANSWER") throw new Error("expected an answer: " + JSON.stringify(body).slice(0, 300));
  heard.order = body.data.interpretation.transcript;
  await page.getByText(body.data.answer.title).first().waitFor(); mark("order_answer"); await page.waitForTimeout(1500);
  await page.getByText(body.data.answer.title).first().evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  mark("order_scrolled"); await page.waitForTimeout(6000);
}));

writeFileSync(path.join(OUT, "heard60.json"), JSON.stringify(heard, null, 1));
console.log("transcripts heard by the live app:", heard);
