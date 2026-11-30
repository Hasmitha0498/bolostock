# Product demo video

Source for `BoloStock_Product_Demo.mp4`, the short demo on the landing page and in the GitHub release.
It is recorded from the **live site**, not mocked: a person's recorded voice (`voice/`) is played into Chrome's microphone
input, and everything after that is the real app: Gnani speech to text, Gemini via OpenRouter, review, confirm, the ledger,
tomorrow's readiness and the what-if.

| Step | Command (repo root) | Output |
|---|---|---|
| 0. Prepare the recorded voice (`voice/bleach.*`, `voice/what-to-do.*`) | `python3 video/product-demo/prepare_voice.py` | `work/voice/*.wav` |
| 1. Capture the journey on bolostock.vercel.app | `node video/product-demo/capture.mjs` | `capture/` (frames and event times; a fresh demo salon) |
| 2. Headlines, end card, poster (Manrope) | `node video/product-demo/overlays.mjs` | `overlays/` |
| 3. Edit, mix and render | `python3 video/product-demo/build.py` (`pip install numpy imageio-ffmpeg pillow`) | `output/BoloStock_Product_Demo.mp4`, `.srt`, `.vtt` |

- **Scenes, edit points, zooms, headlines and narration:** `timeline.json`. Every frame is composed in `build.py`: eased zooms, cross-fades between scenes, an opening and a closing card. Scenes stretch to fit their narration.
- **Narration:** drop recordings into `narration/` (see `narration/README.md`); the build places, trims and ducks them.
- **Music:** the team's own generated score from the local video project, or any track you have the rights to via `DEMO_MUSIC=path.wav`. Without one, the demo renders without music.
- Long waits are trimmed between scenes; nothing in the app footage is sped up.
- `capture/`, `work/`, `overlays/` and `output/` are generated and not committed. The rendered MP4 is attached to the GitHub release and copied to `public/media/` for the website.
