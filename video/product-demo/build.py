"""Builds BoloStock_Product_Demo.mp4 from the live captures (capture.mjs) and overlays (overlays.mjs).

Picture: real screencast frames, CFR 30 fps, cropped to the part that matters, with one headline per scene.
Sound: the recorded voice clips at the moment the mic was tapped (the same audio the app heard),
human narration from narration/n1.wav ... n5.wav when present, and the team's own generated score, ducked.
Usage (repo root): python3 video/product-demo/build.py   (needs: pip install numpy imageio-ffmpeg)
"""
import json, os, subprocess, wave
import numpy as np
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
FF = imageio_ffmpeg.get_ffmpeg_exe()
T = json.load(open(os.path.join(HERE, "timeline.json")))
FPS = T["fps"]
W, H = T["size"]
SR = 48000
WORK = os.path.join(HERE, "work"); os.makedirs(WORK, exist_ok=True)
OUTDIR = os.path.join(HERE, "output"); os.makedirs(OUTDIR, exist_ok=True)
CLIPS = os.path.join(HERE, "work", "voice")  # recorded voice, prepared by prepare_voice.py
# The team-owned generated score lives in the local video project (not in git). Without it the demo renders without music.
MUSIC = os.environ.get("DEMO_MUSIC", os.path.join(REPO, "bolostock-video", "assets", "music", "bolostock_temp_score_v2.wav"))


def ff(*args):
    subprocess.run([FF, "-v", "error", "-y", *args], check=True)


SRC_W, SRC_H = 2560, 1440  # capture.mjs window size
FR = T["frame"]  # the app is shown in this frame; headlines sit in the strip below it
runs = {}
for name in {s["run"] for s in T["segments"] if "run" in s}:
    d = os.path.join(HERE, "capture", name)
    runs[name] = {"dir": d, "frames": json.load(open(os.path.join(d, "frames.json"))), "marks": json.load(open(os.path.join(d, "marks.json")))}

headline_files = {}
for h in T["headlines"]:
    texts = list(dict.fromkeys(x["text"] for x in T["headlines"]))
    headline_files[h["seg"]] = os.path.join(HERE, "overlays", f"h{texts.index(h['text'])}.png")

# ---------------------------------------------------------------- timing
plan, t_out = [], 0.0
for i, s in enumerate(T["segments"]):
    if s.get("end"):
        dur = s["hold"]
        speed = None
    else:
        span = s["to"] - s["from"]
        dur = s["hold"] if "hold" in s else span / s.get("speed", 1)
        speed = span / dur
    plan.append({**s, "i": i, "start": t_out, "dur": dur, "speed": speed})
    t_out += dur
TOTAL = t_out


def out_time(run, abs_t):
    """Output time of an absolute capture timestamp, or None if it was cut."""
    for p in plan:
        if p.get("run") != run:
            continue
        rel = abs_t - runs[run]["marks"]["start"]
        if p["from"] <= rel < p["to"]:
            return p["start"] + (rel - p["from"]) / p["speed"]
    return None


voice_events = []
for v in T["voice"]:
    t = out_time(v["run"], runs[v["run"]]["marks"][v["mark"]])
    voice_events.append({**v, "out": t + v["offset"]})

# ---------------------------------------------------------------- picture
seg_files = []
for p in plan:
    out = os.path.join(WORK, f"seg{p['i']:02d}.mp4")
    seg_files.append(out)
    if p.get("end"):
        ff("-loop", "1", "-framerate", str(FPS), "-t", f"{p['dur']:.3f}", "-i", os.path.join(HERE, "overlays", "end.png"),
           "-vf", f"fade=in:st=0:d=0.5:color=0xF7F7F2,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-r", str(FPS), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:v", "libx264", "-preset", "medium", "-crf", "16", out)
        continue
    r = runs[p["run"]]
    t0 = r["marks"]["start"] + p["from"]
    t1 = r["marks"]["start"] + p["to"]
    fr = r["frames"]
    before = [f for f in fr if f["t"] <= t0]
    inside = [f for f in fr if t0 < f["t"] < t1]
    seq = ([{"file": before[-1]["file"], "t": t0}] if before else []) + inside
    lst = os.path.join(WORK, f"seg{p['i']:02d}.txt")
    with open(lst, "w") as fh:
        for k, f in enumerate(seq):
            nxt = seq[k + 1]["t"] if k + 1 < len(seq) else t1
            fh.write(f"file '{os.path.join(r['dir'], 'frames', f['file'])}'\nduration {max(nxt - f['t'], 0.001) / p['speed']:.4f}\n")
        fh.write(f"file '{os.path.join(r['dir'], 'frames', seq[-1]['file'])}'\n")
    x, y, cw, ch = T["crops"][p["crop"]]
    inputs = ["-f", "concat", "-safe", "0", "-i", lst]
    k = SRC_W / W  # crops are written in 1920x1080 coordinates; frames are SRC_W wide
    chain = f"[0:v]scale={SRC_W}:{SRC_H}:flags=lanczos,setsar=1,crop={int(cw*k)}:{int(ch*k)}:{int(x*k)}:{int(y*k)},scale={FR['w']}:{FR['h']}:flags=lanczos,fps={FPS},setsar=1,pad={W}:{H}:{FR['x']}:{FR['y']}:color=0xF7F7F2,drawbox=x={FR['x']-2}:y={FR['y']-2}:w={FR['w']+4}:h={FR['h']+4}:color=0xDCDFD5:t=2[v0]"
    last, n = "v0", 1
    overlays = []
    if p["i"] in headline_files:
        overlays.append((headline_files[p["i"]], 0.0, None, True))
    for f, a, b, fade in overlays:
        inputs += ["-loop", "1", "-framerate", str(FPS), "-i", f]
        fadef = f",fade=in:st=0:d=0.3:alpha=1" if fade and a == 0 else ""
        enable = f":enable='between(t,{a:.2f},{b:.2f})'" if b is not None or a > 0 else ""
        chain += f";[{n}:v]format=rgba{fadef}[o{n}];[{last}][o{n}]overlay=0:0:shortest=1{enable}[v{n}]"
        last, n = f"v{n}", n + 1
    chain += f";[{last}]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[out]"
    ff(*inputs, "-filter_complex", chain, "-map", "[out]", "-t", f"{p['dur']:.3f}", "-r", str(FPS), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", 
       "-c:v", "libx264", "-preset", "medium", "-crf", "16", out)

concat = os.path.join(WORK, "concat.txt")
open(concat, "w").write("".join(f"file '{f}'\n" for f in seg_files))
silent = os.path.join(WORK, "picture.mp4")
ff("-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", silent)

# ---------------------------------------------------------------- sound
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


n_total = int(TOTAL * SR) + SR
speech = np.zeros(n_total)
duck = np.zeros(n_total)  # 1 where speech is playing
srt = []
for v in voice_events:
    a = norm_peak(read_wav(os.path.join(CLIPS, v["clip"])), -3)
    s = int(v["out"] * SR)
    speech[s:s + len(a)] += a[: n_total - s]
    nz = np.nonzero(np.abs(a) > 0.02)[0]
    a0, a1 = v["out"] + nz[0] / SR, v["out"] + nz[-1] / SR
    srt.append((a0, max(a1 + 0.3, a0 + 1.5), v["text"]))  # readable minimum
    duck[s:s + len(a)] = 1
narr_found = []
for n in T["narration"]:
    found = [x for x in sorted(os.listdir(os.path.join(HERE, "narration"))) if os.path.splitext(x)[0] == n["id"] and not x.endswith(".md")]
    if not found:
        continue
    f = os.path.join(WORK, f"{n['id']}.wav")  # any format (m4a, mp3, wav) -> 48 kHz mono WAV, leading/trailing silence trimmed
    ff("-i", os.path.join(HERE, "narration", found[0]), "-af",
       "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=80",
       "-ac", "1", "-ar", str(SR), f)
    a = norm_peak(read_wav(f), -3)
    s = int(n["at"] * SR)
    speech[s:s + len(a)] += a[: n_total - s]
    duck[s:s + len(a)] = 1
    srt.append((n["at"], n["at"] + len(a) / SR, n["text"]))
    narr_found.append(n["id"])

music = read_wav(MUSIC)[int(58 * SR):] if os.path.exists(MUSIC) else np.zeros(n_total)  # the score runs evenly from 58 s
music = np.resize(music, n_total) if len(music) < n_total else music[:n_total]
music = norm_peak(music, -1) * 10 ** (-12 / 20) if music.any() else music
# Smooth ducking: -13 dB more under any speech, 250 ms ramps.
k = int(0.25 * SR)
env = np.convolve(duck, np.ones(k) / k, mode="same")
music *= 10 ** ((-13 * np.clip(env, 0, 1)) / 20)
fade_in, fade_out = int(0.6 * SR), int(2.0 * SR)
end_n = int(TOTAL * SR)
music[:fade_in] *= np.linspace(0, 1, fade_in)
music[end_n - fade_out:end_n] *= np.linspace(1, 0, fade_out)
music[end_n:] = 0
mix = speech + music
mix = mix[:end_n]
mix = np.tanh(mix * 1.1) / np.tanh(1.1)  # gentle soft clip as a safety limiter
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
audio = os.path.join(WORK, "mix.wav")
with wave.open(audio, "w") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

# ---------------------------------------------------------------- mux, subtitles
final = os.path.join(OUTDIR, "BoloStock_Product_Demo.mp4")
# Two-pass loudness normalisation to -16 LUFS, true peak -1.5 dBTP.
probe = subprocess.run([FF, "-hide_banner", "-i", audio, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
m = json.loads(probe[probe.rindex("{"):probe.rindex("}") + 1])
ln = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
      f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=false,aresample=48000")
ff("-i", silent, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy",
   "-af", ln, "-ac", "2", "-c:a", "aac", "-b:a", "192k",
   "-movflags", "+faststart", "-shortest", final)


def ts(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


srt.sort()
with open(os.path.join(OUTDIR, "BoloStock_Product_Demo.srt"), "w") as fh:
    for i, (a, b, text) in enumerate(srt, 1):
        fh.write(f"{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n")
with open(os.path.join(OUTDIR, "BoloStock_Product_Demo.vtt"), "w") as fh:
    fh.write("WEBVTT\n\n")
    for a, b, text in srt:
        fh.write(f"{ts(a).replace(',', '.')} --> {ts(b).replace(',', '.')}\n{text}\n\n")
print(json.dumps({"duration": round(TOTAL, 2), "voice_at": [round(v["out"], 2) for v in voice_events], "narration": narr_found,
                  "segments": [(p["i"], round(p["start"], 2), round(p["dur"], 2)) for p in plan], "file": final}, indent=1))
