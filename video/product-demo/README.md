# Product demo video

Source for the **one-minute product demo**, `docs/BoloStock_Demo_60s.mp4`. The website plays the same cut without burned-in
captions as `public/media/bolostock-product-demo.mp4`, with captions on from its `.vtt`.

It is recorded from the **live site**, not mocked. Hasmitha's recorded voice is played into Chrome's microphone input, and
everything after that is the real app: Gnani speech to text, Gemini via OpenRouter, review, confirm, the ledger and tomorrow's
readiness. The demo shows four spoken commands: **Book** ("Add three hair colour appointments for tomorrow"), **Ask** ("Do I
have enough stock for tomorrow?"), **Record** ("We used 40 grams of bleach powder") and **Decide** ("What should I order
tomorrow?").

**Voice:** every spoken command is Hasmitha's own recording (`voice/`, git-ignored; see `RECORDING_KIT.md`). Commands are
cleaned of background noise and levelled, never edited in a way that changes what the speech engine heard. The explanatory
narration is an AI narrator (`make_narration.py`), a deliberately different voice. The storyboard and the planned extended
walkthrough are in `STORYBOARD_60S.md`.

## One-minute demo (current)

| Step | Command (repo root) | Output |
|---|---|---|
| 1. Prepare the recordings (`voice/book.*`, `ready.*`, `used.*`, `order.*`) | `python3 video/product-demo/prepare_voice.py` | `work/voice/*.wav` |
| 2. Capture the four commands on bolostock.vercel.app, in one fresh demo salon | `node video/product-demo/capture60.mjs` (`CAPTURE_BOOK=0` skips the booking) | `capture/r_*` (frames, event times) and `capture/heard60.json` (what the live app heard) |
| 3. Narration lines | `python3 video/product-demo/make_narration.py` (lines in `narration_lines.json`) | `narration/ai_*.wav` |
| 4. Cards and poster (Manrope) | `DEMO_TIMELINE=timeline60.json DEMO_OVERLAYS=overlays60 node video/product-demo/overlays.mjs` | `overlays60/` |
| 5. Edit, score, mix and render | Done in a local studio workspace (`bolostock-video/`, git-ignored: about 1 GB of footage and renders). It frames the captured footage with camera moves and highlights, adds an original score and sound effects, ducks them under each command, and masters to −14 LUFS. | `output/BoloStock_Demo_60s.mp4`, `.srt`, `.vtt`, `_commands.srt`, `_narration.srt`, `_transcript.txt` |

- **Booking times:** the spoken booking has no times, so the review asks for one per appointment. The app never invents
  times; the capture picks 11:00, 2:00 and 5:00 on screen, as a person would.
- **Captions:** `.srt` and `.vtt`, plus separate `_commands.srt` (her words, in quotes) and `_narration.srt`.
- **Timing:** long waits for the speech engine are trimmed; nothing in the app footage is sped up.

## Earlier narrated demo (v0.4.1)

`timeline.json`, `capture.mjs` and `build.py` produce the earlier two-command demo (`output/BoloStock_Product_Demo.mp4`,
attached to the v0.4.1 release). `build.py` composes every frame itself (eased zooms, cross-fades, opening and closing cards)
over an original synthesized salon ambience (`make_ambience.py`), with no music unless `DEMO_MUSIC=path.wav` points to a
track you have the rights to. Narration recordings dropped into `narration/` (see `narration/README.md`) are placed, trimmed
and ducked automatically.

```bash
python3 video/product-demo/prepare_voice.py   # voice/bleach.*, voice/what-to-do.*
node video/product-demo/capture.mjs
node video/product-demo/overlays.mjs
python3 video/product-demo/make_ambience.py
python3 video/product-demo/build.py           # pip install numpy imageio-ffmpeg pillow
```

## What is committed

`capture/`, `work/`, `overlays/`, `overlays60/`, `narration/*.wav`, `voice/` and `output/` are generated or personal and not
committed. The finished videos are copied to `docs/` and `public/media/`.
