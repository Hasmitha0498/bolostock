"""BoloStock film: narration, timeline, original music, SFX, mix, subtitles.

Usage:  .venv/bin/python build/build_audio.py [--final]

Reads scripts/script.json. Writes build/out/timeline.json, build/out/mix.wav,
output/*.srt, output/*Transcript.txt. Slot recordings (real voice demo
screen recordings) are used when present; otherwise the slot is silent and the
timeline marks it as a placeholder. --final refuses to run if any slot is missing.
"""
import json, os, subprocess, sys, wave, re, hashlib
import numpy as np
import imageio_ffmpeg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FF = imageio_ffmpeg.get_ffmpeg_exe()
SR = 48000
OUT = os.path.join(ROOT, "build", "out")
NARR = os.path.join(ROOT, "assets", "narration")
os.makedirs(OUT, exist_ok=True)
os.makedirs(NARR, exist_ok=True)
FINAL = "--final" in sys.argv
rng = np.random.default_rng(7)

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("command failed: " + " ".join(cmd) + "\n" + r.stderr[-2000:])
    return r

def read_wav(path):
    with wave.open(path) as w:
        assert w.getframerate() == SR and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768

def write_wav(path, stereo):
    data = np.clip(stereo, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((data.T.reshape(-1) * 32767).astype(np.int16).tobytes())

def media_duration(path):
    r = subprocess.run([FF, "-hide_banner", "-i", path], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])

cfg = json.load(open(os.path.join(ROOT, "scripts", "script.json")))

# ---------- narration (TTS, cached by text+voice) ----------
def tts(nid, text):
    key = hashlib.sha1(f"{cfg['voice']}|{cfg['rate']}|{text}".encode()).hexdigest()[:10]
    wav = os.path.join(NARR, f"{nid}_{key}.wav")
    if not os.path.exists(wav):
        for f in os.listdir(NARR):
            if f.startswith(nid + "_"): os.remove(os.path.join(NARR, f))
        aiff = os.path.join(OUT, f"{nid}.aiff")
        run(["say", "-v", cfg["voice"], "-r", str(cfg["rate"]), "-o", aiff, text])
        # gentle cleanup: high-pass rumble, trim edge silence, mono 48 kHz
        run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", aiff, "-af",
             "highpass=f=80,silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
             "silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
             "afade=t=in:d=0.01,areverse,afade=t=in:d=0.04,areverse",
             "-ac", "1", "-ar", str(SR), "-c:a", "pcm_s16le", wav])
        os.remove(aiff)
    x = read_wav(wav)
    rms = np.sqrt(np.mean(x[np.abs(x) > 0.01] ** 2))
    return x * (10 ** (-18 / 20) / rms), wav

# ---------- timeline ----------
t = 0.0
scenes, captions, narr_clips, slot_info, marks = [], [], [], [], {}
for sc in cfg["scenes"]:
    start = t
    cues = {}
    for ev in sc["events"]:
        t += ev.get("gap", 0.0)
        if "narr" in ev:
            audio, path = tts(ev["narr"], ev.get("tts", ev["text"]))
            d = len(audio) / SR
            narr_clips.append((t, audio))
            captions.append({"start": t, "end": t + d, "text": ev["text"], "kind": "narration"})
            cues[ev["narr"]] = t
            cues[ev["narr"] + "_end"] = t + d
            t += d
        if "mark" in ev:
            cues[ev["mark"]] = t
        if "wait" in ev:
            if "mark" in ev: cues[ev["mark"]] = t
            t += ev["wait"]
        if "slot" in ev:
            s = cfg["slots"][ev["slot"]]
            fpath = os.path.join(ROOT, s["file"])
            present = os.path.exists(fpath)
            if FINAL and not present:
                raise SystemExit(f"FINAL BLOCKED: missing real voice recording {s['file']}")
            dur = media_duration(fpath) if present else s["duration"]
            slot_info.append({"id": ev["slot"], "start": t, "end": t + dur, "present": present,
                              "file": s["file"], "spoken": s["spoken"], "what": s["what"]})
            cues[ev["slot"]] = t
            cues[ev["slot"] + "_end"] = t + dur
            if not present:
                captions.append({"start": t + 0.5, "end": t + dur - 0.5,
                                 "text": "[Voice demo slot: real recording pending]", "kind": "slot"})
            t += dur
    scenes.append({"id": sc["id"], "title": sc["title"], "start": start, "end": t, "cues": cues})
TOTAL = round(t + 0.5, 2)
scenes[-1]["end"] = TOTAL
N = int(TOTAL * SR)
print(f"timeline total {TOTAL:.2f}s")

def cue(sid, name):
    return next(s for s in scenes if s["id"] == sid)["cues"][name]

# ---------- original music (procedural, 96 BPM) ----------
BPM = 96; BEAT = 60 / BPM; BAR = 4 * BEAT
def hz(m): return 440 * 2 ** ((m - 69) / 12)
# Dmaj9 | Bm7 | Gmaj7 | A6sus   (MIDI)
CHORDS = [[50, 57, 61, 64, 66], [47, 54, 57, 62, 66], [43, 50, 54, 59, 62], [45, 52, 57, 62, 64]]
tt = np.arange(N) / SR
music = np.zeros((2, N))

def add(sig, at, buf, pan=0.0, gain=1.0):
    i = int(at * SR)
    if i < 0: sig, i = sig[-i:], 0
    if i >= N: return
    seg = sig[: N - i] * gain
    buf[0, i:i + len(seg)] += seg * np.sqrt(0.5 * (1 - pan))
    buf[1, i:i + len(seg)] += seg * np.sqrt(0.5 * (1 + pan))

def piano(f, dur=2.4, vel=0.5):
    n = int(dur * SR); x = np.arange(n) / SR
    env = np.exp(-x * 2.2) * (1 - np.exp(-x * 400))
    s = sum((0.6 ** k) * np.sin(2 * np.pi * f * (k + 1) * x * (1 + 0.0004 * k)) * np.exp(-x * k * 1.2) for k in range(5))
    return s * env * vel

def pad(freqs, dur):
    n = int(dur * SR); x = np.arange(n) / SR
    env = np.minimum(1, x / 1.2) * np.minimum(1, (dur - x) / 1.2)
    s = sum(np.sin(2 * np.pi * f * x) + 0.5 * np.sin(2 * np.pi * f * 1.003 * x + 1) for f in freqs)
    return s * env / len(freqs)

def bass(f, dur):
    n = int(dur * SR); x = np.arange(n) / SR
    env = (1 - np.exp(-x * 60)) * np.exp(-x * 0.9)
    return (np.sin(2 * np.pi * f * x) + 0.15 * np.sin(4 * np.pi * f * x)) * env

def kick():
    n = int(0.35 * SR); x = np.arange(n) / SR
    return np.sin(2 * np.pi * (45 + 60 * np.exp(-x * 30)) * x) * np.exp(-x * 12)

def band_noise(dur, lo, hi, decay):
    n = int(dur * SR); spec = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    spec[(f < lo) | (f > hi)] = 0
    x = np.fft.irfft(spec, n); x /= np.max(np.abs(x)) + 1e-9
    return x * np.exp(-np.arange(n) / SR * decay)

shaker = band_noise(0.12, 5000, 12000, 40)
s1_end, s2_end, s3_end = scenes[0]["end"], scenes[1]["end"], scenes[2]["end"]
closing = next(s for s in scenes if s["id"] == "S9")
m_start = cue("S1", "record")            # faint pulse enters with the frozen record
end_music = closing["start"] + 1.0
bar_t = m_start; b = 0
while bar_t < end_music:
    ch = CHORDS[b % 4]
    if bar_t < s1_end:   lvl, perc, mel = 0.35, 0, 0      # sparse, curious
    elif bar_t < s2_end: lvl, perc, mel = 0.7, 1, 1      # gentle repeating rhythm
    elif bar_t < s3_end: lvl, perc, mel = 0.85, 0, 2     # warmer reveal
    else:                lvl, perc, mel = 0.8, 1, 2
    add(pad([hz(m + 12) for m in ch[1:]], BAR + 1.2), bar_t, music, 0, 0.10 * lvl)
    add(bass(hz(ch[0] - 12), BAR), bar_t, music, 0, 0.22 * lvl)
    pattern = [0, 2, 3] if mel == 1 else ([0, 1.5, 2, 3] if mel == 2 else [0])
    for k, bt in enumerate(pattern):
        note = ch[1 + (k + b) % 4] + 12
        add(piano(hz(note)), bar_t + bt * BEAT, music, -0.3 + 0.2 * k, 0.16 * lvl)
    if perc:
        for bt in range(4):
            if bt in (0, 2): add(kick(), bar_t + bt * BEAT, music, 0, 0.18 * lvl)
            add(shaker, bar_t + (bt + 0.5) * BEAT, music, 0.4, 0.035 * lvl)
    bar_t += BAR; b += 1
# closing resolution: one ringing Dmaj9 voicing
for k, m in enumerate([50, 57, 62, 66, 69, 76]):
    add(piano(hz(m), dur=6.0, vel=0.5), closing["start"] + 1.0 + 0.06 * k, music, -0.4 + 0.16 * k, 0.15)
add(pad([hz(m) for m in [62, 66, 69, 73]], 7.0), closing["start"] + 1.0, music, 0, 0.12)

# ducking envelope: -9 dB under narration, -22 dB under real voice slots
env = np.ones(N)
def duck(a, b, db, ramp=0.35):
    g = 10 ** (db / 20); i0, i1 = int(a * SR), int(b * SR)
    r = int(ramp * SR)
    seg = np.full(max(i1 - i0, 1), g)
    env[i0:i1] = np.minimum(env[i0:i1], seg[: max(0, min(i1, N) - i0)])
    for j in range(r):
        w = 1 - (1 - g) * (j / r)
        if 0 <= i0 - r + j < N: env[i0 - r + j] = min(env[i0 - r + j], 1 - (1 - g) * (j / r))
        if 0 <= i1 + r - j - 1 < N: env[i1 + r - j - 1] = min(env[i1 + r - j - 1], 1 - (1 - g) * (j / r))
for c in captions:
    if c["kind"] == "narration": duck(c["start"] - 0.1, c["end"] + 0.1, -9)
for s in slot_info: duck(s["start"], s["end"], -22)
fade_out = TOTAL - 2.5
env *= np.clip((TOTAL - tt) / 2.5, 0, 1)
music *= env

# ---------- sound effects (original, synthesized) ----------
sfx = np.zeros((2, N))
def squeeze():
    n = int(0.7 * SR); x = np.arange(n) / SR
    s = band_noise(0.7, 200, 1600, 0) * (np.sin(np.pi * x / 0.7) ** 2) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * x))
    return s
def tap():
    n = int(0.12 * SR); x = np.arange(n) / SR
    return np.sin(2 * np.pi * 1350 * x) * np.exp(-x * 60)
def chime(notes=(76, 81), spacing=0.09):
    out = np.zeros(int(1.8 * SR))
    for k, m in enumerate(notes):
        n = int(1.6 * SR); x = np.arange(n) / SR
        s = (np.sin(2 * np.pi * hz(m) * x) + 0.25 * np.sin(2 * np.pi * hz(m) * 2.76 * x) * np.exp(-x * 8)) * np.exp(-x * 3.5) * (1 - np.exp(-x * 900))
        i = int(k * spacing * SR); out[i:i + n] += s[: len(out) - i]
    return out
add(squeeze(), cue("S1", "squeeze") + 0.15, sfx, -0.1, 0.22)
add(band_noise(0.25, 300, 3000, 18), cue("S1", "used") - 0.2, sfx, 0.1, 0.07)   # bowl / brush
for k, m in enumerate(["m1", "m2", "m3", "m4"]):
    add(band_noise(0.2, 400, 4000, 22), cue("S2", m), sfx, -0.3 + 0.2 * k, 0.05)
add(tap(), cue("S3", "app"), sfx, 0, 0.06)
add(chime(), cue("S5", "stock") - 0.15, sfx, 0, 0.09)                           # confirmed transaction
add(chime((74, 78, 81), 0.12), cue("S5", "order") - 0.1, sfx, 0.1, 0.06)         # new insight
add(chime((74, 81), 0.1), cue("S7", "received"), sfx, 0, 0.07)

# ---------- voice bus: narration + real slot audio ----------
voice = np.zeros(N)
for at, a in narr_clips:
    i = int(at * SR); voice[i:i + len(a)] += a[: N - i]
for s in slot_info:
    if s["present"]:
        tmp = os.path.join(OUT, s["id"] + ".wav")
        run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", os.path.join(ROOT, s["file"]), "-vn",
             "-af", "highpass=f=80,loudnorm=I=-18:TP=-3", "-ac", "1", "-ar", str(SR), tmp])
        a = read_wav(tmp); i = int(s["start"] * SR); voice[i:i + len(a)] += a[: N - i]

mix = music + sfx + np.vstack([voice, voice])
premix = os.path.join(OUT, "premix.wav")
write_wav(premix, mix * 0.6)

# two-pass loudness normalisation to -14 LUFS, -1.5 dBTP
r = subprocess.run([FF, "-hide_banner", "-i", premix, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True)
m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", premix, "-af",
     f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true",
     "-ar", str(SR), os.path.join(OUT, "mix.wav")])
# stems for the editable project
write_wav(os.path.join(ROOT, "assets", "music", "bolostock_original_score.wav"), music)
write_wav(os.path.join(ROOT, "assets", "sound-effects", "bolostock_sfx_bed.wav"), sfx)

# ---------- outputs: timeline, subtitles, transcript ----------
json.dump({"total": TOTAL, "fps": 30, "final": FINAL, "scenes": scenes, "captions": captions, "slots": slot_info},
          open(os.path.join(OUT, "timeline.json"), "w"), indent=1)

def ts(x):
    ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); mi, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02}:{mi:02}:{s:02},{ms:03}"
srt_caps = sorted(captions + [{"start": s["start"] + 1.0, "end": s["start"] + 5.5, "text": s["spoken"], "kind": "voice"}
                              for s in slot_info if s["present"]], key=lambda c: c["start"])
for i, c in enumerate(srt_caps):   # keep every cue on screen long enough to read (min 1.2 s)
    nxt = srt_caps[i + 1]["start"] - 0.05 if i + 1 < len(srt_caps) else TOTAL
    c["end"] = max(c["end"], min(c["start"] + 1.2, nxt))
with open(os.path.join(ROOT, "output", "BoloStock_Round2_Subtitles.srt"), "w") as f:
    for i, c in enumerate(srt_caps, 1):
        f.write(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n\n")
with open(os.path.join(ROOT, "output", "BoloStock_Round2_Transcript.txt"), "w") as f:
    f.write("BoloStock: The Missing 40 Grams\nRound 2 submission film, narration transcript\n")
    f.write("Narration: synthetic voice (macOS 'Tara', en-IN). Not recorded by a person.\n\n")
    for sc in scenes:
        f.write(f"[{ts(sc['start'])[:-4]}] {sc['id']}: {sc['title']}\n")
        for c in srt_caps:
            if sc["start"] <= c["start"] < sc["end"]:
                who = {"narration": "Narrator", "voice": "User (real voice command)", "slot": "PENDING"}[c["kind"]]
                f.write(f"  {who}: {c['text']}\n")
        for s in slot_info:
            if sc["start"] <= s["start"] < sc["end"] and not s["present"]:
                f.write(f"  User (real voice command, NOT YET RECORDED): \"{s['spoken']}\"\n")
        f.write("\n")
print("audio + timeline written")
