# Voice backend report

What the voice backend handover (`BoloStock_Voice_Backend_Handover.docx`, 1 Dec 2026) asked for, what is built on branch `voice-backend`, how to reproduce each workflow, and the test evidence.

Every voice change goes through the same path as a typed entry: interpret (no change) → review screen → **Confirm and save** → one database transaction → the saved screen. Nothing is stored before Confirm, and a repeated Confirm applies once.

## How to reproduce

```bash
npm install
npm run db:local          # throwaway PostgreSQL on :54329, leave it running
cp .env.example .env.local   # then set DATABASE_URL=postgres://bolostock:bolostock@localhost:54329/bolostock
npm run db:migrate
npm run dev               # http://localhost:3000
```

1. Open http://localhost:3000 → **Open the salon demo**. Each browser gets its own copy of the sample salon; **Reset demo** restores it.
2. Go to **Make an entry** (`/entry`). With `GNANI_API_KEY` and `OPENROUTER_API_KEY` in `.env.local`, tap the mic and speak. Without keys, the labelled development simulator replays the same sentences, and typed entries get the same checks.
3. Review, then **Confirm and save**. Questions are answered on the same screen.

The sample salon has two Lightening bookings tomorrow (11:00 AM, service 219; 3:00 PM, service 220), 120 g bleach, 830 g Mocha 5.3 and 3,000 ml developer. Colour service already uses 60 g Mocha 5.3 and 90 ml developer per appointment.

## The nine workflows

| # | Workflow | Status | By voice | On screen |
|---|---|---|---|---|
| 1 | Bookings | **Partly** | "Add three hair-colour bookings tomorrow at 11 AM, 2 PM and 5 PM." → review lists three Colour service bookings with tomorrow's date, 11:00 AM, 2:00 PM and 5:00 PM → Confirm → **See the plan** shows them. A count that differs from the times, a missing time, a time outside 08:00–22:00, an unknown service or a duplicate keeps Confirm disabled. | `/plan` → **+** next to a service books one more tomorrow at an automatic time (no time picker). |
| 2 | Service recipe | **Partly** | "Hair colour needs 60 g colour and 90 ml developer." → review shows each new amount next to the current one → Confirm. Unmentioned products keep their estimates. | `/plan` → edit the amount per appointment for a product. |
| 3 | Readiness | **Fully** | "Are we ready for tomorrow?" | `/plan` |
| 4 | Consumption | **Fully** | "Priya used 40 grams of bleach powder for service 218." → Confirm. A repeat confirm does not deduct twice. | `/entry`, typed |
| 5 | Shortage impact | **Fully** | After step 4: "Which bookings are at risk tomorrow?" → "2 bookings tomorrow are at risk: Lightening at 11:00 AM (service 219) and Lightening at 3:00 PM (service 220). Bleach powder is about 20 g short." | `/plan` shows the gap; the per-booking list is voice/Ask only. |
| 6 | Purchase advice | **Partly** | "What should I order?" | `/todo`, `/plan` |
| 7 | What-if | **Fully** | "Can we take one more lightening appointment?" → the forecast; nothing is booked. | `/plan` → **What if we add one more lightening?** |
| 8 | Operational changes | **Fully** | "Cancel the 2 PM appointment." → review shows that booking → Confirm: it is CANCELLED, tomorrow's demand drops, stock is unchanged. "We received two litres of developer." → +2,000 ml. | `/plan` → **−** cancels the latest booking of a service tomorrow. |
| 9 | History and correction | **Fully** | "Undo the last stock update." → review shows the entry and each balance before and after → Confirm adds an undo entry. "What changed today?" lists stock entries, undos and plan changes with counts. | `/activity` lists both kinds, marks undone entries "Undone" and links both ways. Undo has no button. |

Why "partly":
- **1 Bookings:** no customer, staff or resource on a booking, so those constraints are not checked. Bookings have a start time only, no end. The handover sentence "at 11, 2 and 5" fails through real speech: Gnani speech-to-text writes it as "at 11:25" (see Known limits). Typed or with AM/PM, it works.
- **2 Service recipe:** estimates are stored per service and product, but not versioned and with no effective date. Changing one never rewrites past entries or costs.
- **6 Purchase advice:** uses stock on hand, usage and a buffer. There are no purchase proposals or incoming stock, so "incoming" is not counted.

## Not built (out of scope by the user's choice, 1 Dec 2026)

| Item | Status |
|---|---|
| Login, users and roles (authorisation, "insufficient permissions") | Not built. Data is scoped to a demo-session cookie; "another device" works only with the same cookie. |
| Preview tokens with record versions | Not built. Drafts expire and are re-checked on confirm under a session lock, with an idempotency key per draft. |
| Multi-turn follow-ups ("Cancel the second one", "Make that 120 ml") | Not built. Each sentence stands alone. |
| Spoken replies (TTS) | Not built. Answers are on screen. |
| Stock reservations | Not built. Readiness compares booked demand with recorded stock. |
| Recipe versioning | Not built. See workflow 2. |

## Known limits

- **Speech-to-text merges a list of hours.** Gnani writes "at eleven, two and five" (and "at 11, 2 and 5") as "at 11:25"; "eleven o'clock, two o'clock and five o'clock" became "11:00:20:50". The guards then ask for the missing times instead of guessing. Saying AM/PM ("11 AM, 2 PM and 5 PM") is heard correctly. The live clip uses that wording.
- **The Plan screen shows tomorrow only.** Bookings for other days are stored and cancellable by voice, but not listed on screen.
- **Bookings in one draft share a timestamp** in the audit trail, so their order within "what changed" is not fixed.
- **"What changed today" reads the 50 newest items.** A day with more changes undercounts; the answer itself shows the six newest.
- **Undo can reverse sample history.** "Undo the last stock update" on a fresh demo picks the newest sample entry if nothing new was recorded.
- **Simulator plan changes are recorded as VOICE.**
- **Language model latency.** On 1 Dec 2026 the OpenRouter route to Gemini (Google AI Studio) was slow: a full request often took 10–40 s, with or without this branch's prompt. Calls stop at 15 s (`PROVIDER_TIMEOUT`, "please try again"), and nothing is saved.

## Contract v1.2

`packages/contracts/voice.ts` is co-owned with Hasmitha. v1.2 is additive, and every v1.0 and v1.1 message stays valid:
- intents `BOOK`, `CANCEL_BOOKING`, `SET_RECIPE` and `UNDO`;
- question kind `AT_RISK_BOOKINGS`;
- optional `bookings[]`, `cancel` and `recipe`;
- `cancel.meridiem`, and optional `VoiceContextV1.serviceTypes`.

**It needs Hasmitha's agreement before merging.**

## Test evidence

All on 1 Dec 2026, branch `voice-backend`, against local PostgreSQL (`npm run db:local`).

| Command | Result |
|---|---|
| `npm run check` | Lint and types clean; 14 test files, 167 tests passed (unit, integration on real PostgreSQL, voice package) |
| `npx playwright test` (no keys) | 14 passed, 3 skipped (the live voice journeys skip without keys) |
| `npm run build`, then `E2E_LIVE_VOICE=1 npx playwright test tests/e2e/voice-live.spec.ts -g "handover"` | Handover acceptance journey **passed** in 2.1 min (9 spoken steps, run 4 of 4). Runs 1 to 3 stopped on `PROVIDER_TIMEOUT` twice in a row on one step, or on assertions fixed since (see below) |
| `npm run test:e2e:voice` (all three journeys) | **Not green on 1 Dec.** One full run: all three journeys stopped on `PROVIDER_TIMEOUT` twice in a row (demo video at clip 05, PRD path at clip 11, handover at clip 22). Every transcript was heard correctly; the language model did not answer within 15 s |
| `npx tsx --env-file=.env.local packages/voice/scripts/eval.ts` | 30/41 (27 fixtures + 14 rewordings). All 11 misses were `PROVIDER_TIMEOUT`; every answer that came back was correct. Per call p50 10.5 s, max 15.0 s (the cap). Re-running the 11: 3 more correct, 8 timed out again |

The handover journey (`tests/e2e/voice-live.spec.ts`, clips 21 to 28 plus clip 01) checks stored values through `/api/readiness`, `/api/activity` and `/api/products` after each step:
1. "Hair colour needs sixty grams of colour and ninety ml of developer." → a RECIPE plan change for Colour service, 60 g and 90 ml. These match the sample estimate, so the values are unchanged but the change is recorded.
2. "Add three hair-colour bookings tomorrow at eleven AM, two PM and five PM." → Colour service bookings tomorrow at 11:00, 14:00 and 17:00 salon time; readiness needs 180 g Mocha 5.3 and 470 ml developer.
3. "Priya used forty grams of bleach powder for service two one eight." → bleach 80 g. Tomorrow's lightening is then short; the sample stock otherwise covers it.
4. "Are we ready for tomorrow?" → about 20 g short; readiness is AT_RISK, bleach needs 100 g and is 20 g short.
5. "Which bookings are at risk tomorrow?" → names Lightening at 11:00 AM (service 219) and at 3:00 PM (service 220), bleach about 20 g short.
6. "Cancel the two PM appointment." → only 11:00 and 17:00 remain booked, a cancellation is recorded, developer demand drops to 380 ml and no balance changes. The CANCELLED status itself is checked in `tests/integration/bookings.test.ts`; through the API it shows as the booking leaving tomorrow's booked list plus the "Cancelled …" plan change.
7. "We received two litres of developer." → developer 3,000 → 5,000 ml.
8. "Undo the last stock update." → developer back to 3,000 ml; the newest activity item is the undo entry.
9. "What changed today?" → "3 stock entries and 5 plan changes today", listing the undo, the cancellation, the three bookings and the recipe.

The handover's "what to purchase" and "simulate additional bookings" steps are covered by the first two journeys (clips 03, 04 and 15).

Language model latency on 1 Dec: the same requests sent directly, without hedging, took 3 to 57 s, with this branch's prompt (about 2,170 input tokens) and with `main`'s (about 1,680). Both returned about 70 to 130 output tokens and no reasoning tokens, so the wait was queueing at the provider. With only a handful of requests, this does not show whether the larger v1.2 prompt changes latency.
