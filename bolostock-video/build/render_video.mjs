// Renders compositions/film.html frame by frame (deterministic) and encodes the film.
//   node build/render_video.mjs                 -> output/BoloStock_Round2_<ROUGH|Final>.mp4
//   node build/render_video.mjs --stills 3,12.5 -> build/out/stills/*.png only
// Requires build/out/timeline.json and build/out/mix.wav from build_audio.py.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const FF = execFileSync(path.join(ROOT, ".venv/bin/python"), ["-c", "import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())"]).toString().trim();
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, "build/out/timeline.json"), "utf8"));
const FPS = 30;
const args = process.argv.slice(2);
const stillsArg = args.includes("--stills") ? args[args.indexOf("--stills") + 1] : null;

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
await page.addInitScript((tl) => { window.TL = tl; }, TL);
await page.goto("file://" + path.join(ROOT, "compositions/film.html"));
await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });

if (stillsArg) {
  const dir = path.join(ROOT, "build/out/stills"); fs.mkdirSync(dir, { recursive: true });
  for (const s of stillsArg.split(",").map(Number)) {
    await page.evaluate((t) => window.renderAt(t), s);
    await page.screenshot({ path: path.join(dir, `t${s.toFixed(2).padStart(6, "0")}.png`) });
  }
  await browser.close(); process.exit(0);
}

const name = TL.final ? "BoloStock_Round2_Final_Demo.mp4" : "BoloStock_Round2_ROUGH_CUT.mp4";
const out = path.join(ROOT, "output", name);
const frames = Math.round(TL.total * FPS);
const present = TL.slots.filter((s) => s.present);
// inputs: 0 = frames, 1 = mix, 2.. = real slot recordings overlaid full-frame in their time windows
const ffArgs = ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-i", path.join(ROOT, "build/out/mix.wav")];
let filter = "[0:v]scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[base0]"; let last = "base0";
present.forEach((s, i) => {
  ffArgs.push("-itsoffset", String(s.start), "-i", path.join(ROOT, s.file));
  filter += `;[${i + 2}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xF7F7F2,fps=${FPS}[r${i}]`;
  filter += `;[${last}][r${i}]overlay=enable='between(t,${s.start},${s.end})':eof_action=pass[base${i + 1}]`; last = `base${i + 1}`;
});
ffArgs.push("-filter_complex", filter, "-map", `[${last}]`, "-map", "1:a",
  "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS),
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart", out);
const ff = spawn(FF, ffArgs, { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  await page.evaluate((t) => window.renderAt(t), f / FPS);
  const buf = await page.screenshot({ type: "jpeg", quality: 94 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (f % 300 === 0) console.log(`frame ${f}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close();
console.log("wrote", out);
