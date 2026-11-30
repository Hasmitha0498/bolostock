# BoloStock Round 2 film: QA report

Film: *The Missing 40 Grams*. Audit date: 30 Nov 2026.
File audited: `output/BoloStock_Round2_ROUGH_CUT.mp4`

## Submission status

**BLOCKED BY MISSING ASSET OR CAPABILITY**

The current BoloStock build has no live voice. `lib/integrations/voice-engine.ts` exports `voiceEngine = null`, `lib/integrations/voice-client.ts` returns no recorder, `packages/voice/` is empty, and `/api/voice/status` reports `live.available: false, reason: VOICE_PACKAGE_NOT_INSTALLED`. The entry screen says "Live voice is not connected yet", and Ask BoloStock says "Asking out loud will work once live voice is connected."

So the three scenes that must prove voice (4, 6 and 7) **cannot be filmed honestly yet**. The rough cut keeps them as clearly marked integration slots. As the brief requires, it is not named `BoloStock_Round2_Final_Demo.mp4`, it carries a "ROUGH CUT · NOT FOR SUBMISSION" tag, and `build_audio.py --final` refuses to build while any slot recording is missing. The development simulator was **not** used in the film.

### What you need to do to reach READY

1. Merge Satish's `packages/voice` and wire the two plug points (`voice-engine.ts`, `voice-client.ts`).
2. Fix the product defect listed under "Product integrity" (`500.000 g`) before filming, because it shows on screen.
3. Screen-record three real takes at 1920×1080 with microphone audio, using a clean browser profile with no other tabs or notifications. Save them to the paths below and trim each one to start on the first meaningful action:
   - `assets/screen-recordings/scene4_voice_consume.mp4`: Make an entry, then the mic, then the spoken command *"Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218."*, then the recognised lines and the review screen, then **Confirm and save**. Start from **Reset demo** so Mocha is at 830 g.
   - `assets/screen-recordings/scene6_voice_question.mp4`: on Ask BoloStock, the mic, then *"What should I order?"*, then the answer.
   - `assets/screen-recordings/scene7_voice_receive.mp4`: the mic, then *"We received two tubes of Mocha 5.3."*, then the review showing `2 tubes × 100 g = 200 g`, then **Confirm and save**.
4. Re-capture the result stills from the same voice session: run `node build/capture_app.mjs`, adjusted so it doesn't reset or type the entries. The Scene 5 and Scene 7 result screens must come from the voice run. Today they come from a typed entry (see "Product integrity").
5. Change the `"40 g spoken"` chip in Scene 5 only if the real recognised value differs.
6. Run `.venv/bin/python build/build_audio.py --final` and then `node build/render_video.mjs`. This writes `BoloStock_Round2_Final_Demo.mp4` with the tag removed, the slot durations taken from the recordings, and the real command audio mixed in at speech priority.
7. Re-run the checks in the Technical results section. Listen to the whole film once, and check the SRT against the real spoken commands.

## Technical results (measured with ffmpeg 7.1 on the rendered file)

| Check | Required | Measured | Result |
|---|---|---|---|
| Container | MP4 | MP4 (faststart) | Pass |
| Duration | about 2:40, under 3:00 | 2:36.13 | Pass. Real slot takes may change it; budget is 40 s + 16 s + 10 s |
| Resolution / aspect | 1920×1080, 16:9 | 1920×1080, SAR 1:1, DAR 16:9 | Pass |
| Frame rate | 30 fps CFR | 30 fps, 4,684 frames | Pass |
| Video codec | H.264 | H.264 High, yuv420p, tv range, BT.709 tags | Pass. Fixed during QA: the first render was full-range `yuvj420p` with BT.470 tags |
| Audio codec | AAC 48 kHz | AAC-LC, 48 kHz stereo, 192 kb/s | Pass |
| File size | (none) | 11.7 MB | OK |
| Decode check | no errors | full decode `-v error`: 0 errors | Pass |
| Black frames | none unexpected | blackdetect (0.3 s, th 0.05): none. Only the intended 1 s fade at the end | Pass |
| Silence | none unexpected | silencedetect (−45 dB, 1.5 s): only 153.5 s to 156.1 s, the final fade | Pass |
| Integrated loudness | about −14 LUFS | −14.1 LUFS | Pass |
| True peak | ≤ −1 dBTP | −1.3 dBTP | Pass |
| Loudness range | (none) | 23.9 LU | Expected in the rough cut: the three slot windows (66 s) hold only music ducked by 22 dB. Re-measure after the real takes |
| Watermark | none in the final | rough cut has a deliberate "NOT FOR SUBMISSION" tag | Removed automatically in `--final` |
| A/V sync | (none) | narration cues and visual cues come from one `timeline.json`, and frames render at exact timestamps | Pass by construction. Confirm by viewing |
| Overlay path for real recordings | (none) | tested with a synthetic 1280×720 clip: it appears only in its time window, scaled and padded to 1080p | Pass |

## Audio results

- **Narration:** synthetic macOS voice "Tara (English (India))" at 158 wpm. Each line is generated separately, high-passed at 80 Hz, trimmed and RMS-matched. Narration lines never overlap.
- **Music:** an original procedural score (`build/build_audio.py`) at 96 BPM in D major (Dmaj9, Bm7, Gmaj7, A6sus). Piano-like keys, a pad and a warm sine bass, with soft kick and shaker only in the problem and demo sections. It is silent for the opening squeeze and enters with the frozen 830 g record. It ducks 9 dB under narration and 22 dB under the voice slots, then ends on a ringing Dmaj9.
- **Sound effects:** synthesized squeeze, bowl, four soft montage ticks, one UI tap, a confirmation chime, an insight chime and a receipt chime. There are no whooshes and no typing sounds.
- **Not done: subjective listening audit.** I could not play audio back in this environment, so nobody has heard the mix yet. Pronunciation ("Mocha five point three", "BoloStock", "rupees"), naturalness, pauses, how the music feels and any clicks are **unverified**. A person has to listen once at normal speed before submission. If the TTS sounds robotic, record a human narrator. Each line is one file in `assets/narration/`, and line timing follows clip length automatically.

## Visual results

I reviewed stills at 17 timestamps across every scene, plus 4 frames decoded from the encoded MP4, plus a 640×360 phone-size sheet.

| Scene | Time | Review |
|---|---|---|
| 1 Mystery | 0:00–0:08 | Illustrated tube, bowl and scale counting 0 to 40 g, then "40 g used", then a hard cut to the frozen "830 g" record. Labelled "Dramatized illustration of the problem." Reads clearly. |
| 2 Problem | 0:08–0:23 | Four event cards slide in (Priya −40 g, Ananya −60 ml, Meera −15 ml, delivery +2 tubes) while the record card stays still. The headline changes to "The record needs updating." Clean. |
| 3 Reveal | 0:23–0:34 | Question card, then the wordmark, then the real dashboard rising into frame. Fixed in QA: the logo lingered behind the app frame. |
| 4 Demo | 0:34–1:14 | **Slot placeholder** over a dimmed real entry screen. |
| 5 Result | 1:14–1:33 | Real result screen. Highlights appear in order: Mocha card (830 to 790 g), then ₹414, then the amber "New: Time to order". Then a maths panel (830 − 40 = 790, below the 800 g reorder point) and the signature chain. Key values are legible at phone size. The shrunken screenshot in the maths phase is small on phones, but the panel carries the numbers. |
| 6 Intelligence | 1:33–1:56 | Real dashboard, then the **slot**, then the real Ask BoloStock answer with the Mocha card highlighted, then the "Why" panel built from the app's own explanation (490 g over 7 days is 70 g a day; 70 × 10 + 100 = 800 g). |
| 7 Resolution | 1:56–2:14 | Real Things to do page, then the **slot**, then the real receipt result (790 to 990 g, "Order warning cleared") and the conversion chip. Fixed in QA: the chip overlapped the app buttons. |
| 8 Vision | 2:14–2:21 | Salons are marked "WORKING TODAY". Construction and hotel housekeeping are dashed and marked "FUTURE". |
| 9 Closing | 2:21–2:36 | Forest background, wordmark, both lines and a 1 s fade. Readable hold time. |

- **Type:** Manrope only (OFL), weights 600 and 800. Burned-in captions are 36 px on a dark pill and sit inside a 46 px bottom margin. App frames end at y = 924, so captions never cover app controls or stock values.
- **Safe areas:** key text is at least 150 px from the left and right edges. The rough-cut tag sits in the top-right corner and goes away in the final.

## Subtitle audit

- The SRT has 25 cues (22 narration lines and 3 slot markers), made from the same text as the narration. Numbers and names match the script exactly: BoloStock, Saluna Studio, Priya, Mocha 5.3, Developer 20 vol, service 218, ₹414. "Saluna Studio" and "Developer 20 vol" appear on screen in the app captures, not in the narration.
- No em dashes (grep count 0). Every cue lasts at least 1.2 s: "Used." was 0.35 s and was fixed.
- The slot cues read `[Voice demo slot: real recording pending]`. In `--final` mode they are replaced by the spoken command text. **Check those cues against what was actually said in each take.**
- Timing comes from the TTS clip lengths, not from speech recognition, so it is accurate to the audio by construction.

## Product integrity

| Item | Status |
|---|---|
| Real microphone input captured | **No.** Live voice is not integrated |
| Command interpreted by the real integrated voice module | **No.** No module exists |
| Transaction confirmed and ledger updated | Yes, from a **typed** entry (`source: MANUAL`) through the real `/api/drafts/validate`, review screen and **Confirm and save** |
| Stock values verified | Yes. Mocha 830 to 790 g, developer 3,000 to 2,940 ml, service 218 cost ₹414 (₹360 + ₹54), new alert "790 g left, below its reorder point of 800 g". Receipt: 2 tubes × 100 g = 200 g, 790 to 990 g, warning cleared. Raw API output is in `assets/app-captures/capture_log.json` |
| Intelligence from real app data | Yes. Ask BoloStock with LOW_STOCK (question tapped, not spoken) returned Bleach powder 120 g and Mocha 5.3 790 g, with the reorder maths |
| Question asked by voice | **No.** Pending slot |
| Sample data disclosed | Yes. The app shows "Sample salon" and "All names and figures are sample data" |
| Product defect seen on screen | Ask and To-do cards show "Suggested order: 10 × **100.000 g**" (three decimals). Fix the formatting before filming |
| Dev-only noise | The Next.js dev badge ("1 Issue") was hidden in captures. Record the final takes from a production build (`next build && next start`) to avoid it |

## Acceptance scorecard

These are honest scores for the rough cut. Creative scores can't override the blocker.

| Dimension | Score | Note |
|---|---|---|
| Storytelling | 8 | The arc works. The middle can't land until the slots hold real footage |
| Hook | 8 | The 40 g vs 830 g contrast is clear. Illustration rather than real footage is a little less visceral |
| Visual design | 8 | Consistent brand, restrained motion. Unfilled slots break the flow |
| Product clarity | 7 | Clear except for the voice step itself |
| Voice demonstration | **0** | None exists yet. This is the blocker |
| Intelligence proof | 8 | Real numbers and real explanations. The `100.000 g` defect is visible |
| Narration | unscored | Synthetic and not yet heard by anyone |
| Music and sound | unscored | Measures well (−14.1 LUFS, −1.3 dBTP) but has not been heard |
| Editing | 8 | Pacing fits 2:36. Recheck after real takes change the slot lengths |
| Submission readiness | **0** | Blocked |

## Things I did not claim

The film makes no time-saving, cost-saving, accuracy, multilingual or customer-adoption claims. Other industries are labelled "Future".
