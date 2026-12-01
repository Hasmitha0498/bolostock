# Product demo video

Source for `BoloStock_Product_Demo.mp4`, the short demo on the landing page and in the GitHub release.
It is recorded from the **live site**, not mocked: a person's recorded voice (`voice/`) is played into Chrome's microphone
input, and everything after that is the real app: Gnani speech to text, Gemini via OpenRouter, review, confirm, the ledger,
tomorrow's readiness and the what-if.

**Voice:** every spoken command is Hasmitha's own recording (`voice/`, git-ignored; see `RECORDING_KIT.md`), played into the live site's microphone. Narration is a human recording if present, otherwise an AI narrator (`make_narration.py`, a deliberately different voice). The new 60-second storyboard and the extended walkthrough are in `STORYBOARD_60S.md`.

| Step | Command (repo root) | Output |
|---|---|---|
| 0. Prepare the recorded voice (`voice/bleach.*`, `voice/what-to-do.*`) | `python3 video/product-demo/prepare_voice.py` | `work/voice/*.wav` |
| 1. Capture the journey on bolostock.vercel.app | `node video/product-demo/capture.mjs` | `capture/` (frames and event times; a fresh demo salon) |
| 2. Headlines, end card, poster (Manrope) | `node video/product-demo/overlays.mjs` | `overlays/` |
| 2b. Salon ambience (original, synthesized) | `python3 video/product-demo/make_ambience.py` | `work/ambience.wav` |
| 2c. AI narrator for lines without a human recording | `python3 video/product-demo/make_narration.py` | `narration/ai_*.wav` |
| 60-s cut: capture (your voice, live site) | `node video/product-demo/capture60.mjs` (add `CAPTURE_BOOK=1` once voice booking is reliable) | `capture/r_*` |
| 60-s cut: cards and build | `DEMO_TIMELINE=timeline60.json DEMO_OVERLAYS=overlays60 node video/product-demo/overlays.mjs`, then the same env plus `DEMO_NAME=BoloStock_Demo_60s` for `build.py` | `output/BoloStock_Demo_60s.*` |
| 3. Edit, mix and render | `python3 video/product-demo/build.py` (`pip install numpy imageio-ffmpeg pillow`) | `output/BoloStock_Product_Demo.mp4`, `.srt`, `.vtt` |

- **Scenes, edit points, zooms, headlines and narration:** `timeline.json`. Every frame is composed in `build.py`: eased zooms, cross-fades between scenes, an opening and a closing card. Scenes stretch to fit their narration.
- **Narration:** drop recordings into `narration/` (see `narration/README.md`); the build places, trims and ducks them.
- **Sound bed:** an original salon ambience (room tone, a distant hairdryer, scissors, tool clinks, a faint wordless murmur), ducked 10 dB under commands and 6 dB under narration. There's no music unless you set `DEMO_MUSIC=path.wav` to a track you have the rights to.
- **Captions:** `.srt` and `.vtt` for the player, plus separate `_commands.srt` (in quotes) and `_narration.srt`.
- Long waits are trimmed between scenes; nothing in the app footage is sped up.
- `capture/`, `work/`, `overlays/` and `output/` are generated and not committed. The rendered MP4 is attached to the GitHub release and copied to `public/media/` for the website.
