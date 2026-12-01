"""AI narrator for the product demo: renders the narration lines with a synthetic voice that is clearly not Hasmitha's.

It writes narration/ai_<id>.wav only where no human recording narration/<id>.* exists, so a human read always wins.
Commands are never generated here: they are Hasmitha's own recordings in voice/.

Voice: macOS "Tara (English (India))" by default (set NARRATOR_VOICE to change). Check the licence before any
public use; a human narrator or a licensed TTS service is the safer choice for a public upload.
Usage (repo root): python3 video/product-demo/make_narration.py
"""
import os, subprocess, json
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = os.environ.get("NARRATOR_VOICE", "Tara (English (India))")
RATE = os.environ.get("NARRATOR_RATE", "172")
LINES = json.load(open(os.path.join(HERE, "narration_lines.json")))
out_dir = os.path.join(HERE, "narration")
os.makedirs(out_dir, exist_ok=True)
for nid, text in LINES.items():
    human = [f for f in os.listdir(out_dir) if os.path.splitext(f)[0] == nid and not f.endswith(".md")]
    if human:
        print(f"{nid}: human recording {human[0]} kept"); continue
    aiff = os.path.join(out_dir, f"ai_{nid}.aiff"); wav = os.path.join(out_dir, f"ai_{nid}.wav")
    for _ in range(4):   # the system voice occasionally renders an overlong take; retry those
        subprocess.run(["say", "-v", VOICE, "-r", RATE, "-o", aiff, text], check=True)
        r = subprocess.run([FF, "-hide_banner", "-i", aiff], capture_output=True, text=True).stderr
        h, m, s = r.split("Duration: ")[1].split(",")[0].split(":")
        if float(h) * 3600 + float(m) * 60 + float(s) <= 0.5 * len(text.split()) + 1.5: break
    subprocess.run([FF, "-v", "error", "-y", "-i", aiff, "-af", "highpass=f=80,equalizer=f=3000:t=q:w=1.2:g=2,"
                    "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
                    "-ac", "1", "-ar", "48000", wav], check=True)
    os.remove(aiff)
    print(f"{nid}: AI narrator -> {os.path.relpath(wav, HERE)}")
