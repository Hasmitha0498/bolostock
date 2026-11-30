# packages/voice: Satish's voice package (handoff brief)

This folder is reserved for the **headless voice module** owned by Satish.
The BoloStock website (database, ledger, screens, analytics) is already built and
works without it. Live voice shows "not connected yet" until this package is plugged in.

## The rule

**Voice proposes. BoloStock checks, confirms, saves and calculates.**
This package never writes to the database, never calls `/api/transactions/commit`,
never stores stock quantities, prices, costs or alerts, and never answers stock
questions with numbers of its own.

## What to build

```
packages/voice/
  src/index.ts          # public exports below
  src/recorder.ts       # browser microphone capture
  src/interpreter.ts    # transcript -> VoiceInterpretationV1
  src/providers/...     # speech-to-text provider(s), server side
  src/errors.ts         # stable error codes
  test/...
  README.md
  .env.example.voice    # variable NAMES only, never real keys
```

### Required exports (`src/index.ts`)

```ts
import type {
  VoiceRecorderController, VoiceRecorderOptions, VoiceAvailability,
  InterpretAudioArgs, InterpretTextArgs, VoiceInterpretationV1,
} from "../../contracts/voice";

export function createVoiceRecorder(options: VoiceRecorderOptions): VoiceRecorderController;   // browser
export function interpretAudio(args: InterpretAudioArgs): Promise<VoiceInterpretationV1>;       // server
export function interpretText(args: InterpretTextArgs): Promise<VoiceInterpretationV1>;         // server
export function getVoiceAvailability(): VoiceAvailability | Promise<VoiceAvailability>;          // server
export function speakText?(text: string, options?: Record<string, unknown>): Promise<void>;      // optional
```

Please keep browser code (`createVoiceRecorder`) and server code (`interpretAudio`,
`interpretText`, provider keys) in separate modules, so no key can reach a browser bundle.
If that needs two entry points (for example `src/client.ts` and `src/server.ts`), say so
and we change the two import lines below.

### Recorder events

`subscribe(listener)` must emit `{ state }` with these states, driven by what is really happening:
`IDLE`, `REQUESTING_PERMISSION`, `LISTENING`, `UPLOADING`, `PROCESSING`,
`READY` (with `audio: Blob` and `mimeType`), `ERROR` (with `errorCode`), `CANCELLED`.

Error codes the website already explains in plain English:
`PERMISSION_DENIED`, `NO_AUDIO`, `UNSUPPORTED_BROWSER`, `PROVIDER_TIMEOUT`.
Unavailability reasons: `PROVIDER_NOT_CONFIGURED` (missing key) and any other stable code.

## The frozen contract

- Types: [`packages/contracts/voice.ts`](../contracts/voice.ts) (`VoiceInterpretationV1`, `VoiceContextV1`, recorder types)
- Runtime schema: [`packages/contracts/voice-schema.ts`](../contracts/voice-schema.ts). The host rejects any unknown field.
- Do not change either file without agreement from both owners.

Contract rules (PRD section 10): keep the transcript; never invent a product or number
that wasn't said; set `productId` only for a safe catalogue match, otherwise `null` plus
`alternatives`; return `NEEDS_CLARIFICATION` or `UNSUPPORTED` with `issues` instead of guessing;
receipts in packs come back as `quantity: 2, unit: "tube"`. The host converts tubes to grams
from the catalogue. Never hardcode pack sizes.

## Test data you can use without the website

- `fixtures/voice/voice-context.sample.json`: the catalogue context (ten products, aliases, allowed units, four people, service references) exactly as the host will pass it.
- `fixtures/voice/voice-fixtures.json`: 15 transcripts with the expected `VoiceInterpretationV1` and what the host will do with each (golden commands plus edge cases).
- Regenerate both with `npm run voice:fixtures`.

At least one live audio test with different natural wording is expected before handoff.
Target: Indian-accented English (`en-IN`), Chrome on desktop and Android, over HTTPS.

## How the website connects this package (two lines)

1. Server: `lib/integrations/voice-engine.ts`
   ```ts
   import * as satishVoice from "@/packages/voice/src";
   export const voiceEngine: VoiceEngine | null = satishVoice;
   ```
2. Browser: `lib/integrations/voice-client.ts`
   ```ts
   import { createVoiceRecorder } from "@/packages/voice/src";
   export function createBrowserRecorder(options) { return createVoiceRecorder(options); }
   ```

Then `/api/voice/status` reports `LIVE`, the microphone on **Make an entry** becomes active,
recorded audio is posted to `POST /api/voice/interpret` (multipart `audio`), the host validates
your JSON against the schema and calls the same `prepareDraft()` used by every input,
and the person reviews and confirms. Nothing else in the app changes.

## Verify after merging

```bash
npm run check          # lint, types, unit and integration tests (contract tests included)
npm run test:e2e       # browser journeys
```
