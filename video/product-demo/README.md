# Product demo video (51 s)

Source for `BoloStock_Product_Demo.mp4`, the short demo on the landing page and in the GitHub release.
It is recorded from the **live site**, not mocked: the spoken lines are AI-generated clips (Gnani text to speech, from
`tests/e2e/fixtures/voice-audio/`) fed into Chrome's microphone input, and everything after that is the real app:
Gnani speech to text, Gemini via OpenRouter, review, confirm, the ledger, tomorrow's readiness and the what-if.

| Step | Command (repo root) | Output |
|---|---|---|
| 1. Capture the journey on bolostock.vercel.app | `node video/product-demo/capture.mjs` | `capture/` (frames and event times; a fresh demo salon) |
| 2. Headlines, end card, poster (Manrope) | `node video/product-demo/overlays.mjs` | `overlays/` |
| 3. Edit, mix and render | `python3 video/product-demo/build.py` (`pip install numpy imageio-ffmpeg`) | `output/BoloStock_Product_Demo.mp4`, `.srt`, `.vtt` |

- **Edit points, crops, headlines and narration times:** `timeline.json`.
- **Narration:** drop recordings into `narration/` (see `narration/README.md`); the build places, trims and ducks them.
- **Music:** the team's own generated score from the local video project, or any track you have the rights to via `DEMO_MUSIC=path.wav`. Without one, the demo renders without music.
- Waiting time while the model works is sped up, and the video says so on screen.
- `capture/`, `work/`, `overlays/` and `output/` are generated and not committed. The rendered MP4 is attached to the GitHub release and copied to `public/media/` for the website.
