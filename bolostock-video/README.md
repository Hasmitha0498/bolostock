# BoloStock Round 2 film: *The Missing 40 Grams*

This is a deterministic, editable video project. HTML/SVG compositions are rendered frame by frame with Playwright, then encoded by ffmpeg. Audio (narration, original score, sound effects, mix) is built with Python and numpy.

**Status: blocked.** Live voice is not integrated yet. See `output/BoloStock_Video_QA_Report.md`.

## Layout

```
scripts/script.json        narration lines, scene order, cue marks, voice-slot definitions  <- edit the film here
compositions/film.html     all scene visuals; renderAt(t) draws any timestamp
compositions/thumbnail.html
build/build_audio.py       TTS narration, timeline.json, original music, SFX, ducking, loudnorm, SRT, transcript
build/render_video.mjs     frames -> H.264/AAC MP4; overlays real slot recordings when present
build/capture_app.mjs      re-captures real app screens (needs BoloStock running on :3100)
build/render_thumbnail.mjs
assets/                    app captures, narration clips, score and SFX stems, fonts, screen-recordings/ (voice takes go here)
output/                    MP4, SRT, transcript, thumbnail, QA report, licences
```

## Rebuild

```bash
cd bolostock-video
python3 -m venv .venv && .venv/bin/pip install numpy imageio-ffmpeg   # first time only
.venv/bin/python build/build_audio.py          # rough cut (slots as placeholders)
node build/render_video.mjs                    # -> output/BoloStock_Round2_ROUGH_CUT.mp4 (about 2.5 min to render)
node build/render_video.mjs --stills 12,80.5   # quick stills to build/out/stills/
```

When all three real recordings are in `assets/screen-recordings/`:

```bash
.venv/bin/python build/build_audio.py --final && node build/render_video.mjs   # -> output/BoloStock_Round2_Final_Demo.mp4
```

`--final` fails if any recording is missing. Slot lengths follow the recordings automatically.

## Common edits

- **Change a line:** edit `text` (and `tts` for pronunciation) in `script.json`. Only that clip is re-synthesised.
- **Human narration:** replace the `assets/narration/nXX_*.wav` files, keeping the names (48 kHz mono WAV). Line timing follows clip length.
- **Visual tweak:** edit `film.html`, check with `--stills`, then re-render.

## Upload (after the film reaches READY)

Upload as Unlisted or Public. Use the thumbnail PNG and add the SRT as English subtitles. Captions are also burned in, so the SRT is mainly for search and accessibility.
