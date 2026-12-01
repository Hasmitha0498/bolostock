"""Renders BoloStock_Product_Demo.mp4 from the live-site captures (capture.mjs) and cards (overlays.mjs).

Picture: every output frame is composed here. Each scene shows real screencast frames, with an eased zoom from one
region to another, a headline strip, and a cross-fade into the next scene. Opening and closing cards drift gently.
No part of the app footage is sped up; long waits are trimmed between scenes instead.
Sound: narration (narration/n1..n8, any format) placed per scene, the recorded command lines (voice/, via
prepare_voice.py) at the moment the mic was tapped, and an original salon ambience (make_ambience.py) that ducks
10 dB under commands and 6 dB under narration. Music only if DEMO_MUSIC is set.
Scenes stretch (holding the last frame) to fit their narration, so nothing is cut short.

Usage (repo root): python3 video/product-demo/build.py   (pip install numpy imageio-ffmpeg pillow)
"""
import json, os, subprocess, wave
import numpy as np
import imageio_ffmpeg
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
FF = imageio_ffmpeg.get_ffmpeg_exe()
T = json.load(open(os.path.join(HERE, os.environ.get("DEMO_TIMELINE", "timeline.json"))))
NAME = os.environ.get("DEMO_NAME", "BoloStock_Product_Demo")
OVERLAYS = os.path.join(HERE, os.environ.get("DEMO_OVERLAYS", "overlays"))
FPS = T["fps"]
W, H = T["size"]
FR = T["frame"]
XF = T["xfade"]
SR = 48000
SRC_W, SRC_H = 2560, 1440  # capture.mjs window size
OAT, LINE = (247, 247, 242), (220, 223, 213)
WORK = os.path.join(HERE, "work"); os.makedirs(WORK, exist_ok=True)
OUTDIR = os.path.join(HERE, "output"); os.makedirs(OUTDIR, exist_ok=True)
CLIPS = os.path.join(WORK, "voice")  # prepared by prepare_voice.py
# The team-owned generated score lives in the local video project (not in git). Without it there is no music bed.
# No music by default (the brief asks for none). Set DEMO_MUSIC=path.wav to add a track you have the rights to.
MUSIC = os.environ.get("DEMO_MUSIC", "")
# Original salon ambience made by make_ambience.py. Level relative to its own file; ducked under any voice.
AMBIENCE = os.environ.get("DEMO_AMBIENCE", os.path.join(HERE, "work", "ambience.wav"))
AMBIENCE_GAIN_DB = float(os.environ.get("DEMO_AMBIENCE_GAIN_DB", "13"))


def ff(*args):
    subprocess.run([FF, "-v", "error", "-y", *args], check=True)


def read_wav(path):
    with wave.open(path) as w:
        sr, ch, sw = w.getframerate(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(w.getnframes())
    a = np.frombuffer(raw, dtype={2: np.int16, 4: np.int32}[sw]).astype(np.float64) / (2 ** (8 * sw - 1))
    a = a.reshape(-1, ch).mean(axis=1) if ch > 1 else a
    if sr != SR:
        a = np.interp(np.arange(int(len(a) * SR / sr)) / SR, np.arange(len(a)) / sr, a)
    return a


def norm_peak(a, db):
    return a * (10 ** (db / 20) / max(np.abs(a).max(), 1e-9))


# ---------------------------------------------------------------- inputs
runs = {}
for name in {s["run"] for s in T["scenes"] if "run" in s}:
    d = os.path.join(HERE, "capture", name)
    runs[name] = {"dir": d, "frames": json.load(open(os.path.join(d, "frames.json"))), "marks": json.load(open(os.path.join(d, "marks.json")))}

narr_audio = {}
for nid in T["narration"]:
    names = sorted(os.listdir(os.path.join(HERE, "narration")))
    found = [x for x in names if os.path.splitext(x)[0] == nid and not x.endswith(".md")]   # a human recording wins
    found = found or [x for x in names if os.path.splitext(x)[0] == f"ai_{nid}"]            # else the AI narrator (make_narration.py)
    if found:
        f = os.path.join(WORK, f"{nid}.wav")  # trimmed, 48 kHz mono
        ff("-i", os.path.join(HERE, "narration", found[0]), "-af",
           "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=80"
           f",atempo={T.get('narration_tempo', 1.0)}",
           "-ac", "1", "-ar", str(SR), f)
        narr_audio[nid] = norm_peak(read_wav(f), -3)


def abs_time(run, spec):
    """'mark+1.2' -> absolute capture timestamp."""
    m = runs[run]["marks"]
    for op in ("+", "-"):
        if op in spec:
            k, v = spec.split(op)
            return m[k] + (float(v) if op == "+" else -float(v))
    return m[spec]


# ---------------------------------------------------------------- scene timing
plan, t = [], 0.0
for s in T["scenes"]:
    p = dict(s)
    if "card" in s:
        base = s["dur"]
    else:
        p["t0"], p["t1"] = abs_time(s["run"], s["from"]), abs_time(s["run"], s["to"])
        base = p["t1"] - p["t0"]
    need = 0.0
    if s.get("narration") in narr_audio:
        # A line may run on into the next scene ("spill") when that scene shows what it describes.
        need = T["narration"][s["narration"]]["at"] + len(narr_audio[s["narration"]]) / SR + 0.5 - s.get("spill", 0)
    p["base"], p["dur"] = base, max(base, need)
    p["start"] = t
    t += p["dur"] - XF
    plan.append(p)
TOTAL = t + XF
by_id = {p["id"]: p for p in plan}

# ---------------------------------------------------------------- picture
headline_png = {}
texts = [p["headline"] for p in plan if p.get("headline")]
for i, txt in enumerate(dict.fromkeys(texts)):
    headline_png[txt] = Image.open(os.path.join(OVERLAYS, f"h{i}.png")).convert("RGBA")
cards = {p["card"]: Image.open(os.path.join(OVERLAYS, p["card"])).convert("RGB") for p in plan if "card" in p}
frame_cache = {}


def src_frame(run, abs_t):
    fr = runs[run]["frames"]
    lo, hi = 0, len(fr) - 1
    while lo < hi:  # last frame with timestamp <= abs_t
        mid = (lo + hi + 1) // 2
        if fr[mid]["t"] <= abs_t:
            lo = mid
        else:
            hi = mid - 1
    path = os.path.join(runs[run]["dir"], "frames", fr[lo]["file"])
    if path not in frame_cache:
        if len(frame_cache) > 24:
            frame_cache.pop(next(iter(frame_cache)))
        img = Image.open(path).convert("RGB")
        frame_cache[path] = img if img.size == (SRC_W, SRC_H) else img.resize((SRC_W, SRC_H), Image.LANCZOS)
    return frame_cache[path]


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def render(p, lt):
    """One frame of scene p at local time lt, as an RGB image."""
    if "card" in p:
        img = cards[p["card"]]
        z = 1 + 0.035 * ease(lt / p["dur"])  # gentle drift in
        w, h = W / z, H / z
        return img.resize((W, H), Image.BICUBIC, box=((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2))
    src = src_frame(p["run"], p["t0"] + min(lt, p["base"]))
    a, b = (T["crops"][c] for c in p["zoom"])
    zt = p.get("zoom_at", 0.35)
    k = ease((lt - zt) / 1.3)
    x, y, cw, ch = (a[i] + (b[i] - a[i]) * k for i in range(4))
    s = SRC_W / W
    shot = src.resize((FR["w"], FR["h"]), Image.BICUBIC, box=(x * s, y * s, (x + cw) * s, (y + ch) * s))
    canvas = Image.new("RGB", (W, H), OAT)
    ImageDraw.Draw(canvas).rounded_rectangle((FR["x"] - 2, FR["y"] - 2, FR["x"] + FR["w"] + 1, FR["y"] + FR["h"] + 1), radius=14, outline=LINE, width=2)
    canvas.paste(shot, (FR["x"], FR["y"]))
    if p.get("headline"):
        hl = headline_png[p["headline"]]
        alpha = ease((lt - 0.15) / 0.35)
        if alpha > 0:
            o = hl.copy()
            o.putalpha(o.getchannel("A").point(lambda v: int(v * alpha)))
            canvas.paste(o, (0, 0), o)
    return canvas


picture = os.path.join(WORK, "picture.mp4")
enc = subprocess.Popen([FF, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                        "-c:v", "libx264", "-preset", "medium", "-crf", "18", picture], stdin=subprocess.PIPE)
n_frames = int(round(TOTAL * FPS))
for f in range(n_frames):
    t = f / FPS
    active = [p for p in plan if p["start"] <= t < p["start"] + p["dur"]]
    if not active:
        active = [plan[-1]]
    cur = render(active[-1], t - active[-1]["start"])
    if len(active) > 1:  # cross-fade from the previous scene
        prev = render(active[0], t - active[0]["start"])
        cur = Image.blend(prev, cur, ease((t - active[-1]["start"]) / XF))
    if t > TOTAL - 0.6:  # final fade to oat
        cur = Image.blend(cur, Image.new("RGB", (W, H), OAT), ease((t - (TOTAL - 0.6)) / 0.6))
    enc.stdin.write(cur.tobytes())
enc.stdin.close()
enc.wait()

# ---------------------------------------------------------------- sound
n_total = int(TOTAL * SR) + SR
speech = np.zeros(n_total)
duck = np.zeros(n_total)
cmd = np.zeros(n_total)          # where a recorded command plays
srt, srt_cmd, srt_narr = [], [], []
for v in T["voice"]:
    p = by_id[v["scene"]]
    out = p["start"] + (runs[p["run"]]["marks"][v["mark"]] - p["t0"]) + v["offset"]
    a = norm_peak(read_wav(os.path.join(CLIPS, v["clip"])), -3)
    s = int(out * SR)
    speech[s:s + len(a)] += a[: n_total - s]
    duck[s:s + len(a)] = 1
    cmd[s:s + len(a)] = 1
    nz = np.nonzero(np.abs(a) > 0.02)[0]
    a0, a1 = out + nz[0] / SR, out + nz[-1] / SR
    line = (a0, max(a1 + 0.3, a0 + 1.5), f"“{v['text']}”")   # commands in quotes, so captions tell them apart from narration
    srt.append(line); srt_cmd.append(line)
for p in plan:
    nid = p.get("narration")
    if nid in narr_audio:
        a = narr_audio[nid]
        at = p["start"] + T["narration"][nid]["at"]
        s = int(at * SR)
        speech[s:s + len(a)] += a[: n_total - s]
        duck[s:s + len(a)] = 1
        line = (at, at + len(a) / SR, T["narration"][nid]["text"])
        srt.append(line); srt_narr.append(line)

music = np.zeros(n_total)
if MUSIC and os.path.exists(MUSIC):
    m = read_wav(MUSIC)[int(58 * SR):]  # the score runs evenly from 58 s
    m = np.resize(m, n_total) if len(m) < n_total else m[:n_total]
    music = norm_peak(m, -1) * 10 ** (-11 / 20)
k = int(0.3 * SR)
env = np.convolve(duck, np.ones(k) / k, mode="same")
music *= 10 ** ((-12 * np.clip(env, 0, 1)) / 20)  # duck 12 dB under any voice
end_n = int(TOTAL * SR)
music[: int(0.8 * SR)] *= np.linspace(0, 1, int(0.8 * SR))
music[end_n - int(2.5 * SR):end_n] *= np.linspace(1, 0, int(2.5 * SR))
amb = np.zeros(n_total)
if AMBIENCE and os.path.exists(AMBIENCE):
    a = read_wav(AMBIENCE)
    amb = (np.resize(a, n_total) if len(a) < n_total else a[:n_total]) * 10 ** (AMBIENCE_GAIN_DB / 20)
    env_c = np.convolve(cmd, np.ones(k) / k, mode="same")
    env_v = np.convolve(duck, np.ones(k) / k, mode="same")
    amb *= 10 ** ((-10 * np.clip(env_c, 0, 1) - 6 * np.clip(env_v - env_c, 0, 1)) / 20)   # -10 dB under commands, -6 dB under narration
    amb[: int(0.8 * SR)] *= np.linspace(0, 1, int(0.8 * SR))
    amb[end_n - int(2.0 * SR):end_n] *= np.linspace(1, 0, int(2.0 * SR))
mix = (speech + music + amb)[:end_n]
mix = np.tanh(mix * 1.1) / np.tanh(1.1)
audio = os.path.join(WORK, "mix.wav")
with wave.open(audio, "w") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())

final = os.path.join(OUTDIR, f"{NAME}.mp4")
probe = subprocess.run([FF, "-hide_banner", "-i", audio, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
m = json.loads(probe[probe.rindex("{"):probe.rindex("}") + 1])
ln = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
      f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=false,aresample=48000")
ff("-i", picture, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", ln, "-ac", "2", "-c:a", "aac", "-b:a", "192k",
   "-movflags", "+faststart", "-shortest", final)


def ts(x):
    ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); mi, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{mi:02d}:{s:02d},{ms:03d}"


srt.sort()
with open(os.path.join(OUTDIR, f"{NAME}.srt"), "w") as fh:
    for i, (a, b, text) in enumerate(srt, 1):
        fh.write(f"{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n")
for name, lines in (("commands", sorted(srt_cmd)), ("narration", sorted(srt_narr))):
    with open(os.path.join(OUTDIR, f"{NAME}_{name}.srt"), "w") as fh:
        for i, (a, b, text) in enumerate(lines, 1):
            fh.write(f"{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n")
with open(os.path.join(OUTDIR, f"{NAME}.vtt"), "w") as fh:
    fh.write("WEBVTT\n\n")
    for a, b, text in srt:
        fh.write(f"{ts(a).replace(',', '.')} --> {ts(b).replace(',', '.')}\n{text}\n\n")
print(json.dumps({"duration": round(TOTAL, 2), "narration": sorted(narr_audio), "missing_narration": sorted(set(T["narration"]) - set(narr_audio)),
                  "scenes": [(p["id"], round(p["start"], 2), round(p["dur"], 2)) for p in plan], "file": final}, indent=1))
