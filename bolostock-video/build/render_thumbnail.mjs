import { chromium } from "playwright"; import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
await p.goto("file://" + path.join(ROOT, "compositions/thumbnail.html")); await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: path.join(ROOT, "output/BoloStock_Round2_Thumbnail.png") }); await b.close();
