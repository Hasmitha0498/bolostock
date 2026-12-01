// Renders the text overlays (transparent PNGs), the end card and the poster at 1920x1080 in Manrope.
// Usage (repo root): node video/product-demo/overlays.mjs
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(HERE, process.env.DEMO_OVERLAYS ?? "overlays");
mkdirSync(OUT, { recursive: true });
const T = JSON.parse(readFileSync(path.join(HERE, process.env.DEMO_TIMELINE ?? "timeline.json"), "utf8"));
const K = T.cards ?? {};   // optional per-timeline card text
const FONT = path.resolve(HERE, "../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2");
// Embedded as a data URL: Chrome blocks file:// fonts on a setContent page.
const FONT_DATA = readFileSync(FONT).toString("base64");
const css = `@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${FONT_DATA}) format("woff2");font-weight:200 800}
*{box-sizing:border-box;margin:0}html,body{width:1920px;height:1080px;font-family:Manrope,sans-serif;-webkit-font-smoothing:antialiased}`;

const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
async function render(name, html, transparent = true) {
  await page.setContent(`<html><head><style>${css}</style></head><body style="background:${transparent ? "transparent" : "#F7F7F2"}">${html}</body></html>`);
  await page.evaluate(async () => { await document.fonts.ready; if (!document.fonts.check("700 40px Manrope")) throw new Error("Manrope did not load"); });
  await page.screenshot({ path: path.join(OUT, name), omitBackground: transparent });
}

// Headline bar: bottom centre, Deep Forest pill, white text.
const headlines = [...new Set(T.scenes.filter((x) => x.headline).map((x) => x.headline))];
for (const [i, text] of headlines.entries()) {
  await render(`h${i}.png`, `<div style="position:absolute;left:0;right:0;bottom:30px;display:flex;justify-content:center">
    <div style="background:#194D43;color:#fff;font-size:44px;font-weight:750;letter-spacing:-0.01em;padding:18px 42px;border-radius:999px">${text}</div></div>`);
}
// Opening card (opaque): sets the scene before the app appears.
await render("intro.png", `<div style="height:1080px;display:flex;flex-direction:column;justify-content:center;padding:0 170px;background:#F7F7F2">
  <div style="display:flex;align-items:center;gap:20px"><div style="width:78px;height:78px;border-radius:22px;background:#194D43;color:#fff;font-size:50px;font-weight:800;display:flex;align-items:center;justify-content:center">b</div>
  <div style="font-size:60px;font-weight:800;color:#194D43;letter-spacing:-0.02em">BoloStock</div></div>
  <div style="margin-top:54px;font-size:112px;line-height:1.02;font-weight:800;color:#1D302A;letter-spacing:-0.035em">${K.intro_title ?? "Are we ready<br>for tomorrow?"}</div>
  <div style="margin-top:40px;font-size:40px;font-weight:600;color:#4F5D57">${K.intro_sub ?? "Saluna Studio, a sample salon. Two lightening clients are booked for tomorrow."}</div></div>`, false);

// End card (opaque).
await render("end.png", `<div style="height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;background:#F7F7F2">
  <div style="display:flex;align-items:center;gap:26px"><div style="width:120px;height:120px;border-radius:30px;background:#194D43;color:#fff;font-size:76px;font-weight:800;display:flex;align-items:center;justify-content:center">b</div>
  <div style="font-size:108px;font-weight:800;color:#194D43;letter-spacing:-0.03em">BoloStock</div></div>
  <div style="font-size:50px;font-weight:700;color:#1D302A">${K.end_line1 ?? "Your stock, made simple."}</div>
  <div style="font-size:40px;font-weight:500;color:#4F5D57">${K.end_line2 ?? "Know what tomorrow needs. Before tomorrow begins."}</div>
  <div style="margin-top:26px;font-size:32px;font-weight:700;color:#194D43;background:#E3EEE8;padding:16px 32px;border-radius:999px">Try it: bolostock.vercel.app/demo</div></div>`, false);

// Poster: the business insight, readable at thumbnail size.
await render("poster.png", `<div style="height:1080px;background:#F7F7F2;padding:90px 110px;display:flex;flex-direction:column;justify-content:space-between">
  <div><div style="display:flex;align-items:center;gap:18px"><div style="width:72px;height:72px;border-radius:20px;background:#194D43;color:#fff;font-size:46px;font-weight:800;display:flex;align-items:center;justify-content:center">b</div>
  <div style="font-size:54px;font-weight:800;color:#194D43">BoloStock</div><div style="margin-left:18px;font-size:30px;font-weight:700;color:#194D43;background:#E3EEE8;padding:10px 22px;border-radius:999px">Product demo · 1 min</div></div>
  <div style="margin-top:56px;font-size:92px;line-height:1.05;font-weight:800;color:#1D302A;letter-spacing:-0.03em">${K.poster_title ?? "One spoken entry.<br>Tomorrow's problem, seen today."}</div></div>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:28px">
  ${(K.poster_stats ?? [["2", "appointments tomorrow"], ["100 g", "bleach needed"], ["80 g", "recorded"], ["20 g", "short", true]])
    .map(([n, l, warn]) => [n, l, warn ? "#F7E7CB" : "#fff", warn ? "#7A4B06" : "#1D302A"])
    .map(([n, l, bg, c]) => `<div style="background:${bg};border:2px solid #E2E4DC;border-radius:32px;padding:38px 40px"><div style="font-size:96px;font-weight:800;color:${c};letter-spacing:-0.03em">${n}</div><div style="font-size:34px;font-weight:600;color:#4F5D57;margin-top:6px">${l}</div></div>`)
    .join("")}</div></div>`, false);
await b.close();
console.log("overlays:", headlines.length, "headlines, opening card, end card, poster");
