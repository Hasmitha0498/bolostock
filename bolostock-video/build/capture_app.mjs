// Captures real BoloStock screens from the running app (http://localhost:3100).
// Entries here are submitted with source "MANUAL" (typed). They prove the ledger
// and analytics numbers; they are NOT voice captures.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BOLO_URL ?? "http://localhost:3100";
const OUT = new URL("../assets/app-captures/", import.meta.url).pathname;
const log = {};
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.2 });
const page = await ctx.newPage();
const shot = async (name, full = false) => { await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }); await page.waitForTimeout(900); await page.screenshot({ path: OUT + name + ".png", fullPage: full }); };
await page.goto(BASE + "/"); await page.waitForLoadState("networkidle");
log.reset = await (await page.request.post(BASE + "/api/demo/reset")).json();
await page.goto(BASE + "/"); await page.waitForLoadState("networkidle"); await shot("01_dashboard_before"); await shot("01_dashboard_before_full", true);
await page.goto(BASE + "/entry"); await page.waitForLoadState("networkidle"); await shot("02_entry_screen");
log.voiceStatus = await (await page.request.get(BASE + "/api/voice/status")).json();
log.lowStockBefore = await (await page.request.post(BASE + "/api/questions/answer", { data: { kind: "LOW_STOCK" } })).json();
// Consume entry (typed)
const v1 = await (await page.request.post(BASE + "/api/drafts/validate", { data: { intent: "CONSUME", source: "MANUAL", actorName: "Priya", serviceReference: "218", lines: [ { spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 40, unit: "g" }, { spokenProduct: "developer", productId: "p_developer20", quantity: 60, unit: "ml" } ] } })).json();
log.consumeDraft = v1;
const id1 = (v1.data ?? v1).draftId;
await page.goto(BASE + "/entry/review/" + id1); await page.waitForLoadState("networkidle"); await shot("03_review_consume"); await shot("03_review_consume_full", true);
await page.getByTestId("confirm-save").click(); await page.getByTestId("success-view").waitFor(); await shot("04_success_consume"); await shot("04_success_consume_full", true);
log.lowStockAfter = await (await page.request.post(BASE + "/api/questions/answer", { data: { kind: "LOW_STOCK" } })).json();
log.mochaAfter = await (await page.request.post(BASE + "/api/questions/answer", { data: { kind: "CURRENT_STOCK", productId: "p_mocha53" } })).json();
await page.goto(BASE + "/"); await page.waitForLoadState("networkidle"); await shot("05_dashboard_after_consume");
await page.goto(BASE + "/ask?q=LOW_STOCK"); await page.waitForLoadState("networkidle"); await shot("05b_ask_low_stock"); await shot("05b_ask_low_stock_full", true);
await page.goto(BASE + "/todo"); await page.waitForLoadState("networkidle"); await shot("05c_todo");
// Receive entry (typed)
const v2 = await (await page.request.post(BASE + "/api/drafts/validate", { data: { intent: "RECEIVE", source: "MANUAL", lines: [ { spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 2, unit: "tube" } ] } })).json();
log.receiveDraft = v2;
const id2 = (v2.data ?? v2).draftId;
await page.goto(BASE + "/entry/review/" + id2); await page.waitForLoadState("networkidle"); await shot("06_review_receive");
await page.getByTestId("confirm-save").click(); await page.getByTestId("success-view").waitFor(); await shot("07_success_receive");
await page.goto(BASE + "/"); await page.waitForLoadState("networkidle"); await shot("08_dashboard_after_receive");
// leave the sample salon as it was
log.resetAfter = await (await page.request.post(BASE + "/api/demo/reset")).json();
fs.writeFileSync(OUT + "capture_log.json", JSON.stringify(log, null, 2));
await browser.close();
console.log("done");
