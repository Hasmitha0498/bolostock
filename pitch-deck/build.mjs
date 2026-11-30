// Builds BoloStock_Round2_Pitch_Deck.pdf from deck.html and renders PNG previews.
// Usage: node pitch-deck/build.mjs [previewDir]
import { chromium } from "@playwright/test";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = pathToFileURL(path.join(here, "deck.html")).href;
const out = path.join(here, "BoloStock_Round2_Pitch_Deck.pdf");
const previewDir = process.argv[2];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
await page.goto(html, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: out, width: "1280px", height: "720px", printBackground: true, preferCSSPageSize: true });

if (previewDir) {
  fs.mkdirSync(previewDir, { recursive: true });
  await page.emulateMedia({ media: "print" });
  const slides = await page.$$("section.slide");
  for (let i = 0; i < slides.length; i++) {
    await slides[i].screenshot({ path: path.join(previewDir, `slide-${String(i + 1).padStart(2, "0")}.png`) });
  }
}
await browser.close();
console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + " KB");
