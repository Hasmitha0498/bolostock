# Handover to Satish: build and integrate BoloStock voice

**Deadline:** submission closes **30 Nov 2026, 11:59 PM IST**. Voice is the one missing piece.
**Repo:** https://github.com/Hasmitha0498/bolostock (public) · **Live app:** https://bolostock.vercel.app

## Where things stand

Everything except speech is built, tested and live: the database (Supabase), the stock ledger,
review and confirm, corrections, Things to do, Ask BoloStock, the money summary, and the new
**Are we ready for tomorrow?** check (tomorrow's booked services vs recorded stock, on Home and `/plan`).
On the live site the microphone says **"Voice isn't switched on yet"**, and people type entries instead.
Your package flips that to real speech. **No screen, database or calculation needs to change.**

## What you build (and only this)

A headless module in `packages/voice/` that:

1. Records audio in the browser (start, stop, cancel, clear states).
2. Turns speech into text (Indian English, `en-IN`) on the **server**, with keys kept server side.
3. Turns the text into one JSON object in the contract: `VoiceInterpretationV1` (frozen), or `VoiceInterpretationV1_1` for the new readiness questions.

It must **never** write to the database, calculate stock or cost, or make up a product or number
that wasn't said. If unsure, return `NEEDS_CLARIFICATION` with `issues` and `alternatives`.

Full brief, exports and recorder states: [`packages/voice/README.md`](../packages/voice/README.md).
Contract (do not change without agreeing): [`packages/contracts/voice.ts`](../packages/contracts/voice.ts)
and its runtime schema [`voice-schema.ts`](../packages/contracts/voice-schema.ts). Unknown fields are rejected.

## Test data you can use straight away

- `fixtures/voice/voice-context.sample.json`: the 10 products, aliases and allowed units, 4 people, service numbers. This is exactly what the server passes to `interpretAudio` / `interpretText` as `context`.
- `fixtures/voice/voice-fixtures.json`: 21 transcripts with the expected JSON (11 golden + 10 edge cases), including the bleach story and the four readiness questions.

Must work by voice, in natural wording (not only these exact sentences):

| Say | Your JSON must contain |
|---|---|
| "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218." | `CONSUME`, 2 lines (`p_mocha53` 40 g, `p_developer20` 60 ml), `actorName: "Priya"`, `serviceReference: "218"` |
| "We received two tubes of Mocha 5.3." | `RECEIVE`, `quantity: 2`, `unit: "tube"` (the app converts to 200 g; don't) |
| "We threw away 50 ml of toner because it spilled." | `WASTE`, `wasteReason: "Spilled"` |
| "On service 218, change developer from 60 to 50 ml." | `CORRECT`, `correction: { targetReference: "218", spokenProduct: "developer", oldQuantity: 60, newQuantity: 50, unit: "ml" }` |
| "Priya used 40 grams of bleach powder for service 218." | `CONSUME`, 1 line (`p_bleach` 40 g), `actorName: "Priya"`, `serviceReference: "218"`. This is the hero sentence of the demo. |
| "We received one tin of bleach powder." | `RECEIVE`, `p_bleach`, `quantity: 1`, `unit: "tin"` |
| "What should I order?" / "How much Mocha is left?" / "What did products cost this week?" / "What was wasted?" | `ASK` with `question.kind` `LOW_STOCK` / `CURRENT_STOCK` (+ `productId`) / `USAGE_COST` (+ `period`) / `WASTE_SUMMARY` |

### New in v1.1: readiness questions (backward compatible)

Send `schemaVersion: "1.1"` only for these four questions; everything else can stay `"1.0"`, and every v1.0 message is still accepted.
They are read-only: the host answers from tomorrow's booked services and the ledger, and never books or changes anything.

| Say | `question` |
|---|---|
| "Are we ready for tomorrow?" | `{ kind: "TOMORROW_READINESS" }` |
| "Can we take one more lightening appointment tomorrow?" | `{ kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 1 }` (service types: `Lightening`, `Colour service`, `Hair care and styling`) |
| "What are we short of for tomorrow?" | `{ kind: "MATERIAL_SHORTAGE" }` |
| "What should I do?" | `{ kind: "RECOMMENDED_ACTION" }` |

Types: `VoiceInterpretationV1_1` in `packages/contracts/voice.ts`; schema: `voiceInterpretationSchema` (accepts both versions).

**Your `voice` branch (draft PR) and `main`, checked by test-merging on 30 Nov 2026:**
- `parseVoiceInterpretation` is unchanged (v1.0 in, v1.0 out), so your package compiles on current `main` as it is. The host now uses `parseAnyVoiceInterpretation` for v1.0 or v1.1.
- One merge conflict, in `tests/integration/voice-contract.test.ts`: keep `main`'s two v1.1 tests and your `PROVIDER_NOT_CONFIGURED` test (drop the old `VOICE_PACKAGE_NOT_INSTALLED` one).
- After that, 79 of 83 tests pass. The 4 failures are the readiness fixtures (`ask-ready-tomorrow`, `ask-one-more`, `ask-short`, `ask-what-to-do`): your interpreter only returns v1.0. To pass them, add the four kinds to the `question.kind` enum in `prompt.ts`, allow `serviceType` and `count`, and return `schemaVersion: "1.1"` (validated with `parseAnyVoiceInterpretation`) when one of them is used.

Things the app already does with your output (so you don't have to):
- **Checks misheard numbers.** If "14" comes through as "40", the review screen says "That's about 3× more than usual… Is 40 g right?" Just pass the number you heard.
- **Converts packs** (tubes, bottles, tins) using the catalogue.
- **Fills the person from the service** if only the service number is said.
- **Clears "Nothing recorded yet"** when a usage entry for that service is saved.

## How it plugs in (2 lines, then deploy)

1. Server, `lib/integrations/voice-engine.ts`:
   ```ts
   import * as satishVoice from "@/packages/voice/src";
   export const voiceEngine: VoiceEngine | null = satishVoice;
   ```
2. Browser, `lib/integrations/voice-client.ts`:
   ```ts
   import { createVoiceRecorder } from "@/packages/voice/src";
   export function createBrowserRecorder(options: VoiceRecorderOptions) { return createVoiceRecorder(options); }
   ```
   If you split client and server entry points, change these two imports accordingly.
3. Provider key in Vercel (server only, never `NEXT_PUBLIC_`), then `npx vercel deploy --prod`.

Flow after that: mic → your recorder emits `READY` with audio → app posts it to `POST /api/voice/interpret`
→ your `interpretAudio()` → schema check → the same review screen → person confirms → saved.

## Run it locally

```bash
npm install
npm run db:local        # local PostgreSQL on :54329, leave running
echo "DATABASE_URL=postgres://bolostock:bolostock@localhost:54329/bolostock" > .env.local
npm run db:migrate
npm run dev             # http://localhost:3000, the dev simulator replays the fixtures
```

## Done means

- [ ] `npm run check` passes (lint, types, 49 tests, including `tests/integration/voice-contract.test.ts` and `voice-engine.test.ts`)
- [ ] The golden commands (including the bleach sentence and "Are we ready for tomorrow?") work by **real microphone** on https://bolostock.vercel.app (HTTPS), with different wording too
- [ ] Unknown or unclear speech returns `NEEDS_CLARIFICATION` or `UNSUPPORTED`, never a guess
- [ ] Missing key, denied microphone, timeout and empty audio give stable error codes; the app still loads. The host already maps them: no engine or unavailable → `VOICE_UNAVAILABLE` (503), a thrown error → `PROVIDER_ERROR` (502), over 20 s → `PROVIDER_TIMEOUT` (504), empty audio → `NO_AUDIO`, contract violation → `MALFORMED_INTERPRETATION`. Nothing is saved in any of these cases.
- [ ] No keys in the repo or in browser code
- [ ] `packages/voice/README.md` updated: provider, env variable names, tested browsers and accents, known limits, cost per minute

## How to send it

Branch `voice`, pull request into `main`, touching only `packages/voice/`, the two plug-point files
and `.env.example` (variable names only). Ask Hasmitha to add you as a collaborator if you can't push.
