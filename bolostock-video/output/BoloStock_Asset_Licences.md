# BoloStock film: asset manifest and licences

| Asset | Purpose | Size / length | Source | Rights | Status | Sensitive? |
|---|---|---|---|---|---|---|
| `assets/app-captures/*.png` (14) | Real app screens for Scenes 3, 5, 6 and 7 | 1920×1080 | Captured from the BoloStock app running locally (`build/capture_app.mjs`) | Team's own product. Fictional sample data ("Saluna Studio", sample staff names) | Provisional: the Scene 5 and 7 results must be re-captured from the voice run | None. Sample data only, no personal info, no keys or terminals |
| `assets/app-captures/capture_log.json` | Evidence of the ledger and answer values | (none) | API responses from the same session | Own | Reference | None |
| `assets/narration/n01…n22_*.wav` | Narration | 22 clips, 48 kHz mono | macOS `say`, voice "Tara (English (India))" | **Check this.** Apple's macOS licence allows its system voices for personal, non-commercial content. A public hackathon video is arguably non-commercial but isn't clearly covered. Safer choice: replace with human narration | Provisional | None |
| `assets/music/bolostock_original_score.wav` | Score | 2:36, 48 kHz stereo | Generated procedurally by `build/build_audio.py` (original composition, no samples) | Owned by the team. No third-party rights | Final | None |
| `assets/sound-effects/bolostock_sfx_bed.wav` | Sound effects | 2:36 | Synthesized in `build/build_audio.py` | Owned by the team | Final | None |
| `assets/fonts-references/manrope-*.woff2` | Typeface | (none) | Manrope (copied from `pitch-deck/fonts`) | SIL Open Font License 1.1 (`OFL-LICENSE` included) | Final | None |
| Illustrations (tube, bowl, scale, icons, industry tiles) | Scenes 1, 2 and 8 | Vector, inline in `compositions/film.html` | Drawn as original SVG | Owned by the team | Final | None |
| BoloStock wordmark | Scenes 3 and 9, thumbnail | Vector or CSS | Rebuilt from the app's `components/layout/logo.tsx` style | Own brand | Final | None |
| `assets/screen-recordings/scene4/6/7_*.mp4` | **Real voice demo** | (none) | **Not recorded yet.** Live voice is not integrated | Own | **Missing (blocker)** | Must check for personal info when recorded |

No stock footage, third-party music, samples or stock images are used.
