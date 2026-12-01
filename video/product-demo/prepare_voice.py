"""Turns the recorded voice clips into the WAV files Chrome's microphone input plays.

voice/bleach.<any>      "Priya used 40 grams of bleach powder for service 218."
voice/what-to-do.<any>  "What should I do?"
voice/book.<any>        "Add three hair colour appointments for tomorrow."
voice/ready.<any>       "Do I have enough stock for tomorrow?"
voice/used.<any>        "We used 40 grams of bleach powder."
voice/order.<any>       "What should I order tomorrow?"   (as recorded)

Output: work/voice/<name>.wav, 16 kHz mono 16-bit, silence trimmed, then 2 s of silence before and 1.5 s after
(so starting the recorder never clips the first word). Usage (repo root): python3 video/product-demo/prepare_voice.py
"""
import os, subprocess, sys
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
FF = imageio_ffmpeg.get_ffmpeg_exe()
SRC, OUT = os.path.join(HERE, "voice"), os.path.join(HERE, "work", "voice")
os.makedirs(OUT, exist_ok=True)
missing = []
NAMES = ("bleach", "what-to-do", "book", "ready", "used", "order")   # 60-second set: book, ready, used, order
REQUIRED = os.environ.get("VOICE_REQUIRED", "book,ready,used,order").split(",")
for name in NAMES:
    found = [f for f in sorted(os.listdir(SRC)) if os.path.splitext(f)[0] == name] if os.path.isdir(SRC) else []
    if not found:
        missing.append(name)
        continue
    trim = "silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse"
    pad = "adelay=2000:all=1,apad=pad_dur=1.5,highpass=f=70,loudnorm=I=-18:TP=-2"
    subprocess.run([FF, "-v", "error", "-y", "-i", os.path.join(SRC, found[0]), "-af", f"{trim},{pad}",
                    "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", os.path.join(OUT, f"{name}.wav")], check=True)
    print("prepared", name, "from", found[0])
missing = [m for m in missing if m in REQUIRED]
if missing:
    sys.exit(f"Missing recordings in {SRC}: {', '.join(missing)}")
