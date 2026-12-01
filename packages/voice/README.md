# packages/voice: BoloStock live voice

Headless voice module owned by Satish. It turns a spoken sentence into one
voice interpretation (the contract in [`packages/contracts/voice.ts`](../contracts/voice.ts)):
schemaVersion `1.0` for stock entries and stock questions, and `1.1` only for tomorrow's readiness
questions (`TOMORROW_READINESS`, `SERVICE_CAPACITY` with `serviceType` and `count`, `MATERIAL_SHORTAGE`,
`RECOMMENDED_ACTION`). `serviceType` is normalised to the host's name ("lightning" and "lighting" become
"Lightening"), and `count` is kept only when it was spoken ("one more" and "another" count as 1).

Contract **v1.2** (additive, pending Hasmitha's agreement) is used only for:
- `BOOK`: `bookings[]`, each with `serviceType`, `day` (`TODAY`, `TOMORROW`, an ISO date or null), `time` as heard
  (`"2"` -> `"02:00"`), `spokenTime` and `meridiem` (only when am/pm was said). The host resolves the real date and time.
- `CANCEL_BOOKING`: `cancel` with `reference`, `time`, `meridiem`, `serviceType` and `day`, any of which may be null.
- `SET_RECIPE`: `recipe` with `serviceType` and stock-style `lines` (amounts per appointment).
- `UNDO`: no fields; the host picks the newest stock entry that hasn't been undone.
- The question kind `AT_RISK_BOOKINGS`.

The context may carry `serviceTypes` (the salon's own service names), so bookings and recipes name a real service.

**Voice proposes. BoloStock checks, confirms, saves and calculates.**
This package never writes to the database, never calls `/api/transactions/commit`,
never stores stock, prices, costs or alerts, and never answers stock questions with numbers of its own.

## How it works

```
browser                                   server (/api/voice/interpret)
-------                                   ------------------------------
mic -> AudioWorklet -> 16 kHz mono WAV -> Gnani Prisma v3.0 speech-to-text (en-IN)
                                          -> transcript
                                          -> OpenRouter language model (strict JSON schema)
                                          -> deterministic guards
                                          -> contract schema check -> host prepareDraft() -> review screen
```

- **Recorder** (`src/recorder.ts`, browser): asks for the microphone only on tap, captures with an
  AudioWorklet, downsamples to 16 kHz mono 16-bit WAV (about 32 KB per second, so 30 s is under 1 MB).
  WAV is used because Gnani's REST endpoint does not accept the webm that Chrome records, so the
  host's `preferredMimeTypes` option is ignored. Emits `IDLE`, `REQUESTING_PERMISSION`, `LISTENING`,
  `PROCESSING`, `READY` (with `audio` and `mimeType: "audio/wav"`), `ERROR` (with `errorCode`) and `CANCELLED`.
  Stops automatically at `maxDurationMs` (30 s) or `maxBytes`. Releases the microphone on stop, cancel and
  dispose. Recordings shorter than 0.3 s or silent are rejected with `NO_AUDIO`.
- **Speech-to-text** (`src/providers/gnani.ts`, server): `POST https://api.vachana.ai/stt/v3`, model
  `prisma-v3.0`, `language_code=en-IN`. 9 s timeout, one retry on a 5xx. The audio is sent once and never stored.
- **Interpreter** (`src/interpreter.ts`, `src/prompt.ts`, server): one OpenRouter call with a strict JSON schema
  and the catalogue context (product ids, names, aliases, units, team names). No prices, balances or history are sent.
- **Guards** (`src/guards.ts`): applied to every model answer before it leaves the package.
  - A `productId` must exist in the catalogue context, otherwise it becomes `null`.
  - `alternatives` are filtered to catalogue ids; an ambiguous match returns `NEEDS_CLARIFICATION` with `PRODUCT_AMBIGUOUS`.
  - Every quantity must have been spoken (digits or words, see `src/numbers.ts`), otherwise it is dropped with `QUANTITY_UNCLEAR`. The model cannot invent a number.
  - Units are normalised (`grams` -> `g`, `tubes` -> `tube`) but never converted. Packs stay packs.
  - Unknown people, unknown service numbers and odd units are passed through as said: the host checks them against live data.
  - Booking and cancel times: the hour (and any minutes) must have been spoken, else `TIME_UNCLEAR`; am/pm is kept only when said.
    A spoken count ("three bookings") must equal the number of times, else `NEEDS_CLARIFICATION`.
  - Service words snap to one of the salon's service types when exactly one fits ("hair colour" -> "Colour service").
  - Recipe lines follow the stock-line rules above. A sentence about an appointment is never read as `UNDO`.
  - Any model failure or unreadable answer becomes `UNSUPPORTED`, never a guess.

## Exports

| Entry point | Exports | Used by |
|---|---|---|
| `src/client.ts` (browser, no keys) | `createVoiceRecorder`, `isRecordingSupported`, `VOICE_ERROR` | `lib/integrations/voice-client.ts` |
| `src/server.ts` (imports `server-only`) | `interpretAudio`, `interpretText`, `getVoiceAvailability`, `engine` | `lib/integrations/voice-engine.ts` |
| `src/index.ts` | types and `VOICE_ERROR` only | anyone |

`speakText` (text-to-speech) is not implemented: it is optional in the contract and not in the demo.

## Environment variables (server only, never `NEXT_PUBLIC_`)

| Variable | Required | Meaning |
|---|---|---|
| `GNANI_API_KEY` | yes | Gnani Vachana API key (speech-to-text) |
| `OPENROUTER_API_KEY` | yes | OpenRouter key (sentence understanding) |
| `VOICE_LLM_MODEL` | no | Defaults to `google/gemini-3.7-flash` (Google endpoints only, no fallback) |
| `VOICE_STT_KEYWORDS` | no | `1` sends product names to Gnani as keywords. Off by default: keyword boosting caused mishearings in an earlier project |

Without both keys, `getVoiceAvailability()` returns `{ available: false, reason: "PROVIDER_NOT_CONFIGURED" }`,
the app boots normally and the microphone says the voice key is not set. The variable names are in the root `.env.example`.

## Error codes

Recorder `ERROR` events: `PERMISSION_DENIED`, `NO_AUDIO`, `UNSUPPORTED_BROWSER` (also on http pages: the microphone needs HTTPS or localhost), `AUDIO_TOO_LARGE`.

Server failures are returned as an `UNSUPPORTED` interpretation (so the host shows "try again" and saves nothing),
with the stable code in `issues[0].code`: `STT_FAILED`, `LLM_FAILED`, `PROVIDER_TIMEOUT`, `NO_AUDIO`,
`UNSUPPORTED_AUDIO_FORMAT`, `EMPTY_TRANSCRIPT`, `MALFORMED_INTERPRETATION`. Missing keys throw
`PROVIDER_NOT_CONFIGURED`, but the host checks availability first and answers `VOICE_UNAVAILABLE`.

## Tests

```bash
npm run check                                              # includes packages/voice/test (no keys, no network)
npx tsx --env-file=.env.local packages/voice/scripts/eval.ts   # live: 27 fixtures + 14 rewordings through the real model
```

The unit tests replay all 27 fixtures through the guards with a stubbed model, and cover a number that was never
spoken, a product id outside the catalogue, junk model output, empty audio, speech-to-text failure, webm rejection
and missing keys.

## Measured results (30 Nov 2026)

| Check | Result |
|---|---|
| Gnani speech-to-text, 5 golden sentences (Gnani TTS voice, en-IN, 16 kHz WAV) | All numbers, units and service ids correct; one mishearing ("Moca" for "Mocha"), handled by the interpreter. 250 to 750 ms per clip |
| Browser recorder through the real entry screen (Chromium fake microphone fed a WAV clip) | Tap to speak -> LISTENING -> Stop -> 16 kHz WAV uploaded to `/api/voice/interpret` -> Gnani transcript returned, status 200 |
| Headless Chromium without microphone permission | Recorder reports `UNSUPPORTED_BROWSER`, the panel offers typed entry, nothing saved. A real Chrome denial (`NotAllowedError`) maps to `PERMISSION_DENIED` |
| Interpreter with a stubbed model (all 21 fixtures through the guards, including the 6 from the demo video) | 21/21, in `npm run check` |
| Live interpreter eval (21 fixtures + 14 rewordings) | 35/35, 33/35, 33/35 on three consecutive runs with `google/gemini-3.7-flash` (OpenRouter, served by Google AI Studio). Every answer that came back was correct; the 4 misses were `PROVIDER_TIMEOUT` at the 15 s cap (all three hedged copies still queued). Per call over 105 calls: p50 2.8 s, p90 5.1 s, max 15 s (the cap) |
| Demo-video flow end to end (Chromium fake microphone, Gnani TTS clips in two voices, real Gnani STT + Gemini, confirm in the UI) | 9/9 pass in one session: bleach 40 g for service 218 (120 -> 80 g), "Are we ready for tomorrow?" (20 g short), "What should I do?", "one more lightening appointment" (150 g needed, 70 g short, nothing booked), one tin received (80 -> 580 g, covered), "What are we short of?" (nothing), plus 3 rewordings ("lightning" still matched Lightening). Stop-to-result 2.8 to 4.6 s, one outlier 8.5 s |
| 1 Dec 2026: live eval (27 fixtures + 14 rewordings) | 30/41. All 11 misses were `PROVIDER_TIMEOUT`; every answer that came back was correct. p50 10.5 s, max 15 s (the cap). The provider was slow that day with this prompt and with `main`'s, 3 to 57 s per unhedged call |
| 1 Dec 2026: handover acceptance journey (clips 21 to 28) | Passed once in isolation (2.1 min). The full `npm run test:e2e:voice` run stopped on `PROVIDER_TIMEOUT` in all three journeys. See [docs/voice-backend-report.md](../../docs/voice-backend-report.md) |
| Real human microphone on the hosted HTTPS site | _to run after deploy_ |
| No-key Docker (`docker compose up --build`, no `.env`) | Home 200; voice reports `VOICE_UNAVAILABLE`; nothing saved |

Tested browser: Chrome desktop (macOS). Target accent: Indian English. Hindi, Kannada and Hinglish are **not**
tested and not advertised.

## Cost

- Gnani Prisma speech-to-text: Rs 20 per hour of audio, about **Rs 0.33 per minute**. A 5 to 10 second entry costs about Rs 0.03 to 0.06.
- Language model: one short call per entry (about 1.5k input tokens of instructions and catalogue, about 150 output tokens).
- At 40 entries a day of about 10 s each (about 200 minutes a month per salon), speech-to-text is about **Rs 67 a month** per salon, plus the language model calls.

## Known limits

- Indian-accented English only. Code-mixed Hindi/Kannada sentences are not tested.
- Needs HTTPS (or localhost) for the microphone. Safari and Firefox are not yet tested.
- Background noise and very fast speech can still produce a wrong number; the host's review screen and the
  "about 3x more than usual" check are the safety net, and nothing saves without confirmation.
- Gnani REST limit: 60 requests a minute per key.
- Gnani writes a spoken list of hours ("at eleven, two and five") as one time ("at 11:25"). The guards then ask for
  the missing times. Saying AM/PM ("11 AM, 2 PM and 5 PM") is heard correctly.
