> **Historical (30 Nov 2026):** this was the brief for the voice package. Voice is now built and live in `packages/voice`; see its README for the current state.

# Voice handover for Satish

**Deadline:** submission closes **30 Nov 2026, 11:59 PM IST**. Voice is the one missing piece.

**Goal:** real speech works on https://bolostock.vercel.app, end to end, and `main` stays submission-ready.
**Repo:** https://github.com/Hasmitha0498/bolostock · **Your branch:** `voice` (draft PR *Live voice: Gnani speech-to-text + OpenRouter interpreter*)
**Last checked against `main`:** 30 Nov 2026, release v0.2.2-beta.1.

Work through the parts in order. The checklist at the end is the definition of done: when every box is ticked,
voice is integrated, pushed and verified on the live site.

---

## 1. What changed on `main` since your branch started

Your branch was cut before the **readiness** upgrade. The product's central question is now
**"Are we ready for tomorrow?"**: tomorrow's booked services × the salon's estimate per service, compared with recorded stock.

| Change | What it means for you |
|---|---|
| New hero sentence: *"Priya used 40 grams of bleach powder for service 218."* | Must work by voice. Expected: `CONSUME`, `p_bleach`, 40 g, Priya, service 218. |
| New receipt: *"We received one tin of bleach powder."* | `RECEIVE`, `p_bleach`, `quantity: 1`, `unit: "tin"`. The app converts to 500 g; you don't. |
| Voice contract **v1.1** (`packages/contracts/voice.ts`) | Adds four read-only question kinds. v1.0 is unchanged and frozen. See part 4. |
| `parseVoiceInterpretation` | **Unchanged:** v1.0 in, v1.0 out. Your code compiles as it is. |
| `parseAnyVoiceInterpretation` (new) | Accepts v1.0 **or** v1.1. Use it once you return v1.1 messages. |
| Voice fixtures: 15 → **21** (`fixtures/voice/voice-fixtures.json`) | 6 new: `consume-bleach-218`, `receive-bleach-tin`, `ask-ready-tomorrow`, `ask-one-more`, `ask-short`, `ask-what-to-do`. |
| **CI** (`.github/workflows/ci.yml`) | Every push and PR runs lint, types, all tests (yours too), end-to-end journeys and a Docker boot. No keys needed. |
| PR template, `CONTRIBUTING.md` | The rules for landing changes. |

I test-merged your branch into `main`: **one conflict, then 79 of 83 tests pass.** The 4 failures are the four
readiness questions, which your interpreter doesn't produce yet (part 4).

## 2. Ground rules (unchanged)

- **Voice proposes. The person confirms. The ledger decides.** Your package never writes to the database,
  calculates stock or cost, answers a question with numbers, or invents a product or quantity that wasn't said.
- If unsure, return `NEEDS_CLARIFICATION` with `issues` (and `alternatives` for products). Never guess.
- Keys are read on the server only. Never commit them, never prefix them with `NEXT_PUBLIC_`.
- Touch only: `packages/voice/`, `lib/integrations/voice-engine.ts`, `lib/integrations/voice-client.ts`,
  `.env.example` (names only), `vitest.config.mts` (your include line), and the one test conflict below.
  Anything else, ask Hasmitha first.

## 3. Bring your branch up to date

```bash
git checkout voice
git fetch origin
git merge origin/main
```

One conflict, in `tests/integration/voice-contract.test.ts`. Resolve it like this:

- **Keep** `main`'s two tests: *"accepts v1.1 readiness questions and keeps v1.0 valid"* and *"answers v1.1 readiness questions read-only"*.
- **Keep** your test *"reports live voice as unavailable until the provider keys are set"* (`PROVIDER_NOT_CONFIGURED`).
- **Delete** `main`'s old test *"reports live voice as unavailable until the package is connected"* (`VOICE_PACKAGE_NOT_INSTALLED`). It no longer applies once your package is installed.

Then:

```bash
npm install
npm run db:local          # separate terminal, leave running
npm run check             # expect everything to pass except 4 readiness fixtures in your package test
```

## 4. Add the v1.1 readiness questions

Four spoken questions must reach the app. They are read-only: the app answers from tomorrow's bookings and the ledger.

| Say (any natural wording) | Return |
|---|---|
| "Are we ready for tomorrow?" / "Will we have enough for tomorrow?" | `intent: "ASK"`, `question: { kind: "TOMORROW_READINESS" }` |
| "Can we take one more lightening appointment tomorrow?" | `question: { kind: "SERVICE_CAPACITY", serviceType: "Lightening", count: 1 }` |
| "What are we short of for tomorrow?" | `question: { kind: "MATERIAL_SHORTAGE" }` |
| "What should I do?" | `question: { kind: "RECOMMENDED_ACTION" }` |

`serviceType` is one of `"Lightening"`, `"Colour service"`, `"Hair care and styling"` (null if not said; the app then uses tomorrow's booked service).
`count` is a whole number of **extra** appointments, 1 to 20 (null if not said; the app assumes 1).
Messages using these kinds must have `schemaVersion: "1.1"`. Everything else can stay `"1.0"`.

Changes in your package:

1. **`src/prompt.ts`**
   - `LLM_SCHEMA.question.properties.kind.enum`: add the four kinds.
   - Add `serviceType` (nullable string: the three service types or null) and `count` (nullable integer) to `question.properties` and `required`.
   - `SYSTEM_PROMPT`, under ASK: describe the four kinds with example phrasings, as you did for the others.
2. **`src/guards.ts`**
   - Widen `applyGuards` input and output to `VoiceInterpretation` (from `packages/contracts/voice`).
   - In the ASK branch, pass `serviceType` (only if it's one of the three) and `count` (only a whole number from 1 to 20) through.
   - Return `schemaVersion: "1.1"` when the kind is one of the four new ones, otherwise `"1.0"`.
3. **`src/interpreter.ts`**: return type `Promise<VoiceInterpretation>`, and validate with `parseAnyVoiceInterpretation`.
4. **`src/server.ts`**: `interpretText` and `interpretAudio` return `Promise<VoiceInterpretation>`.
5. **`scripts/eval.ts`** and **`test/`**: widen any `VoiceInterpretationV1` parameters to `VoiceInterpretation`.
6. Add rewordings for the bleach sentence, the tin receipt and the four questions to `test/rewordings.ts`.

Done when `npm run check` passes with **0 failures**, including all 21 fixtures in your package test.

## 5. Keys

| Variable | Where | Who |
|---|---|---|
| `GNANI_API_KEY` | `.env.local` for you; Vercel → Production (server) | You; send it to Hasmitha privately, never in git |
| `OPENROUTER_API_KEY` | same | Needed: the earlier key was revoked |
| `VOICE_LLM_MODEL`, `VOICE_STT_KEYWORDS` | optional | defaults are fine |

Without both keys the app still boots and the mic says voice isn't switched on. That is correct behaviour, and CI checks it.

## 6. Test with a real microphone, locally

```bash
npm run dev     # http://localhost:3000 (Chrome allows the microphone on localhost)
```

Click **Reset demo** first, then say each of these on **Make an entry** or **Ask BoloStock**. Use your own wording too.

| # | Say | You should see |
|---|---|---|
| 1 | "Priya used 40 grams of bleach powder for service 218." | Review: Bleach powder 40 g, 120 g → 80 g, ₹112. After confirming: **This also changes tomorrow's plan**, about 20 g short. |
| 2 | "Are we ready for tomorrow?" | 2 lightening appointments need 100 g, 80 g recorded, about 20 g short. |
| 3 | "Can we take one more lightening appointment?" | 150 g needed, about 70 g short, nothing has been booked. |
| 4 | "What should I do?" | Check the shelf; supplier takes about 3 days; review appointments. |
| 5 | "We received one tin of bleach powder." | Review: 1 tin × 500 g = 500 g. After confirming: 580 g, tomorrow covered again. |
| 6 | "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218." (after Reset) | Two lines, ₹414, Mocha 830 g → 790 g. |
| 7 | "On service 218, change developer from 60 to 50 ml." | Correction, cost ₹414 → ₹405, original kept. |
| 8 | "We threw away 50 ml of toner because it spilled." | Waste, reason Spilled, ₹100. |
| 9 | "What should I order?" / "How much Mocha 5.3 is left?" | Answers from the ledger. |
| 10 | "Priya used 40 grams for service 218." | Asks which product. Confirm is disabled. |
| 11 | "Rahul used 30 grams of the cream." | Offers Keratin mask or Styling gel. |
| 12 | "What will the weather be tomorrow?" | Explains what BoloStock can answer. Nothing saved. |
| 13 | Deny microphone permission | Clear message, typing still works, nothing saved. |

Also run the live model evaluation, `npx tsx packages/voice/scripts/eval.ts` (with keys), and record the result in `packages/voice/README.md`.

## 7. Open the pull request properly

1. Commit to `voice`, then `git push origin voice`.
2. On GitHub, mark the PR **Ready for review** and fill in the template.
3. Wait for **CI** to go green on both jobs: *Lint, types, tests, end-to-end* and *Docker boots with no .env and no keys*.
   If a check fails, open it, read the log, fix and push again. Never merge with a red check.
4. Ask Hasmitha to review. `main` is protected: GitHub only allows the merge once both checks are green,
   Hasmitha has approved, and every review comment is resolved. Pushing straight to `main` is blocked.

## 8. Merge, deploy and verify (with Hasmitha)

The Vercel project is **not** connected to GitHub, so merging does not deploy by itself.

1. Hasmitha merges the PR.
2. Hasmitha adds `GNANI_API_KEY` and `OPENROUTER_API_KEY` in Vercel → Settings → Environment Variables → Production.
3. Hasmitha deploys: `npx vercel deploy --prod` from an up-to-date `main`.
4. Open https://bolostock.vercel.app/api/voice/status: live voice must show `"available": true`.
5. Repeat the table in part 6 on the live site, on a phone and a laptop, in a private window.

## 9. After voice works

- `README.md` → **Status** table: change the voice row to *Live* and name the providers.
- `packages/voice/README.md`: providers, env variable names, tested browsers and accents, known limits, cost per minute.
- Tell Hasmitha, so that the video can be re-recorded with the real microphone (bleach entry, a question, the tin receipt),
  deck slide 11 can name the providers, and a new GitHub release can be made.

---

## Checklist: voice is integrated and submission-ready

**Branch**
- [ ] `voice` has `origin/main` merged in; the one test conflict resolved as in part 3
- [ ] Only allowed files changed (part 2)

**Readiness questions (v1.1)**
- [ ] The four question kinds, `serviceType` and `count` are in the prompt schema and the system prompt
- [ ] Guards pass them through safely and return `schemaVersion: "1.1"` only for them
- [ ] Interpreter validates with `parseAnyVoiceInterpretation`; return types widened
- [ ] Rewordings added for the bleach sentence, the tin and the four questions

**Quality**
- [ ] `npm run check` passes locally with 0 failures (all 21 fixtures)
- [ ] `npm run test:e2e` passes locally
- [ ] Live model evaluation run and recorded in `packages/voice/README.md`
- [ ] No keys anywhere in git history; `.env.example` has names only

**Real microphone (local)**
- [ ] All 13 rows of part 6 behave as described, with your own wording too
- [ ] Unclear speech returns `NEEDS_CLARIFICATION` or `UNSUPPORTED`, never a guess
- [ ] Missing key, denied mic, empty audio and timeout give clear messages and save nothing

**Pull request**
- [ ] PR marked ready, template filled, CI green on both jobs
- [ ] Reviewed and merged by Hasmitha (not pushed straight to `main`)

**Live**
- [ ] Keys set in Vercel Production (server only)
- [ ] `main` deployed; `/api/voice/status` shows voice available
- [ ] Part 6 repeated on https://bolostock.vercel.app on a phone and a laptop

**Docs**
- [ ] README status row updated; `packages/voice/README.md` complete
- [ ] Hasmitha told: video re-record, deck slide 11, new release
