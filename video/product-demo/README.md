# Product demo video (54 s)

Source for `BoloStock_Product_Demo.mp4`, the short demo on the landing page and in the GitHub release.
It is recorded from the **live site**, not mocked: a person's recorded voice (`voice/`) is played into Chrome's microphone
input, and everything after that is the real app: Gnani speech to text, Gemini via OpenRouter, review, confirm, the ledger,
tomorrow's readiness and the what-if.

| Step | Command (repo root) | Output |
|---|---|---|
| 0. Prepare the recorded voice (`voice/bleach.*`, `voice/what-to-do.*`) | `python3 video/product-demo/prepare_voice.py` | `work/voice/*.wav` |
| 1. Capture the journey on bolostock.vercel.app | `node video/product-demo/capture.mjs` | `capture/` (frames and event times; a fresh demo salon) |
| 2. Headlines, end card, poster (Manrope) | `node video/product-demo/overlays.mjs` | `overlays/` |
| 3. Edit, mix and render | `python3 video/product-demo/build.py` (`pip install numpy imageio-ffmpeg`) | `output/BoloStock_Product_Demo.mp4`, `.srt`, `.vtt` |

- **Edit points, crops, headlines and narration times:** `timeline.json`.
- **Narration:** drop recordings into `narration/` (see `narration/README.md`); the build places, trims and ducks them.
- **Music:** the team's own generated score from the local video project, or any track you have the rights to via `DEMO_MUSIC=path.wav`. Without one, the demo renders without music.
- Waiting time while the model works is sped up, and the video says so on screen.
- `capture/`, `work/`, `overlays/` and `output/` are generated and not committed. The rendered MP4 is attached to the GitHub release and copied to `public/media/` for the website.
