# BoloStock

**Run your salon stock. Just say it.** Keep track of what you use, check tomorrow's appointments, and know what to buy, all by speaking.

[![CI](https://github.com/Hasmitha0498/bolostock/actions/workflows/ci.yml/badge.svg)](https://github.com/Hasmitha0498/bolostock/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-194D43.svg)](LICENSE)

**Live demo:** https://bolostock.vercel.app · **Releases:** [GitHub releases](https://github.com/Hasmitha0498/bolostock/releases) ·
Built for Scaler × Wispr Flow *India Runs on Voice*, theme: Livelihoods and small business.

*Bolo* means "speak" in Hindi.

| | |
|---|---|
| **Try the live app** | https://bolostock.vercel.app/demo (sample salon, no sign-up) |
| **Product demo, 1 min** | The real app, recorded on the live site: four spoken commands (book three appointments, is tomorrow covered, 40 g of bleach used, what to order), each understood, checked and confirmed. Plays on the [landing page](https://bolostock.vercel.app/#see-it); file and captions in [docs/](docs/BoloStock_Demo_60s.mp4). |
| **Concept film** | https://youtu.be/c59tmuXOZ-Y: why we built BoloStock (the submitted film). |
| **Submitted version** | The code as submitted on 30 Nov 2026 is tagged [`submission`](https://github.com/Hasmitha0498/bolostock/tree/submission). Since then: live voice (Gnani and Gemini via OpenRouter), bookings, recipes and undo by voice, one *Talk to BoloStock* assistant on every screen, the product demo, and small fixes. |

![BoloStock Home: are we ready for tomorrow?](docs/images/dashboard.jpg)

## The problem

In a salon, workshop or hotel, many people take small amounts from the same shelf all day. Nobody stops to fill in a
stock form, so the record drifts from the shelf. The owner finds out a product has run short when the customer is
already in the chair, and the supplier needs three days.

Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business.

## What BoloStock does

The demo runs on **Saluna Studio**, a fictional salon. Every name and number in it is sample data.

| | |
|---|---|
| **Record in one sentence** | Usage, deliveries and waste, several products at once. Packs convert from the catalogue (1 tin × 500 g = 500 g). Unusual amounts are flagged before saving. |
| **Check, then save** | Every entry is shown back. Nothing changes until a person confirms. Saves are atomic and never counted twice. Corrections keep the original. |
| **Are we ready for tomorrow?** | Tomorrow's booked appointments × the salon's own estimate per service, compared with recorded stock: *Looks covered*, *Needs attention* or *Needs checking*. |
| **What to do** | Check the shelf, the supplier's lead time, review the appointments. A what-if ("Can we take one more lightening appointment?") books nothing. |
| **Run the shelf** | Time to order, money that needs a look (waste, slow stock), services with nothing recorded, product cost per service. |
| **Ask in plain words** | "Are we ready for tomorrow?", "What should I order?", "Which bookings are at risk tomorrow?", "What changed today?". Answers come from the ledger, never invented. |
| **Change the plan** | "Add three hair colour appointments tomorrow at 11, 2 and 5", "Cancel the 2 PM appointment", "Hair colour needs 60 grams of colour and 90 ml of developer". Shown for review first; times not said can be picked on the review screen. |
| **Undo** | "Undo the last stock update" adds a reversal after review; nothing is ever deleted from the history. |
| **Talk to BoloStock** | One assistant on every screen: speak or type. Typed words go through exactly the same review and confirm. Forms and *Tomorrow's plan* remain for people who prefer tapping. |

### Status

| Part | Status |
|---|---|
| Website, ledger, readiness, insights, per-visitor demo | **Live** at https://bolostock.vercel.app |
| Voice capture and speech understanding | **Live** at https://bolostock.vercel.app: the browser records the sentence, Gnani Prisma v3.0 turns speech into text (Indian English), and Gemini 3.7 Flash via OpenRouter turns it into a proposed entry (`packages/voice`). Tap **Talk to BoloStock** on any screen, then speak or type. Without keys (for example a local Docker run) the app still works, says the voice key is not set, and people type the same entry, which gets exactly the same checks. |
| Tested | 186 unit and integration tests and 18 end-to-end runs on desktop and mobile; the live voice journeys run against the real site (see the [latest release](https://github.com/Hasmitha0498/bolostock/releases/latest)). |
| Known limits | Indian English only; Hindi and Kannada are not supported yet. The language model occasionally takes longer than 15 seconds; the app then says so, saves nothing, and a retry usually works. |

## Try it in two minutes

| Step | Bleach recorded | Tomorrow needs | Result |
|---|---|---|---|
| Start | 120 g | 2 lightening × 50 g = 100 g | Looks covered, 20 g to spare |
| "Priya used 40 grams of bleach powder for service 218." | 80 g | 100 g | Needs attention, about 20 g short |
| What-if: one more lightening appointment | 80 g | 150 g | About 70 g short, nothing booked |
| "We received one tin of bleach powder." | 580 g | 100 g | Looks covered again |

1. Open https://bolostock.vercel.app → **Open the salon demo**.
2. **Talk to BoloStock** → tap the mic and say *"Priya used 40 grams of bleach powder for service 218."* (or type it) → check it → **Confirm and save**.
   Bleach goes from 120 g to 80 g, service 218 costs ₹112, and the saved screen says **This also changes tomorrow's plan**.
3. **See tomorrow's plan**: the gap, how it was worked out, what to do, and **What if we add one more lightening?**
4. **Talk to BoloStock** → *"We received one tin of bleach powder."* → 580 g, and tomorrow looks covered again. Try *"Add three hair colour appointments tomorrow at 11, 2 and 5"* and *"Undo the last stock update"* too.
5. **Reset demo** restores the sample salon. It only affects your own copy.

The same scenario is checked by the tests and by an Excel workbook with live formulas
([docs/BoloStock_Readiness_Check.xlsx](docs/BoloStock_Readiness_Check.xlsx)).

![Saved screen: one entry, and tomorrow's plan changes](docs/images/saved.jpg)

## How it works

```
Voice package (Satish)  →  host adapter  →  draft  →  person confirms  →  ledger (PostgreSQL)  →  readiness and insights
 records, transcribes,      schema check,     validates,     nothing saved       atomic, idempotent,       tomorrow's needs vs stock,
 proposes a typed entry     safe errors       prices         before this         corrections kept          order, waste, cost, answers
```

- **Voice proposes, the person confirms, the ledger decides.** The voice package returns a typed proposal
  (`packages/contracts/voice.ts`). The website re-checks every product, unit, person and service.
- **One source of truth.** Stock is the sum of ledger lines. Readiness, alerts, cost and answers are all read from it.
- **Readiness is plain arithmetic.** Needed = booked appointments × estimate per appointment (set by the salon).
  Short = needed − recorded, if positive. No model guesses a number. A booked service with no estimate shows *Needs checking*, never *covered*.
- **Each visitor gets their own salon.** An HTTP-only cookie maps to an isolated copy of the sample data.

## Run it locally

Needs Node.js 20.9 or later.

```bash
npm install
npm run db:local          # throwaway PostgreSQL on :54329, leave it running (data in ~/.bolostock/postgres)
cp .env.example .env.local   # then set DATABASE_URL=postgres://bolostock:bolostock@localhost:54329/bolostock
npm run db:migrate
npm run dev               # http://localhost:3000
```

In development, a clearly labelled **development simulator** on *Make an entry* replays the voice test fixtures.
It is not speech recognition, and it is off in production. Live voice uses Gnani and OpenRouter when `GNANI_API_KEY` and `OPENROUTER_API_KEY` are set.

### With Docker

```bash
docker compose up --build     # http://localhost:3000
```

Starts PostgreSQL 17, applies migrations and serves the production build. No `.env` file or keys needed. CI checks this on every push.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection. Add `?sslmode=require` for managed hosts. |
| `MIGRATION_DATABASE_URL` | No | Session connection for migrations (Supabase session pooler). Defaults to `DATABASE_URL`. |
| `DATABASE_POOL_MAX` | No | Connections per server instance (default 5). |
| `VOICE_SIMULATOR` | No | `on` or `off`. Default: on in development, off in production. |
| `GNANI_API_KEY` | For live voice | Gnani Vachana key, speech-to-text. Server only. |
| `OPENROUTER_API_KEY` | For live voice | OpenRouter key, turns the sentence into an entry. Server only. |
| `VOICE_LLM_MODEL` | No | Default `google/gemini-3.7-flash`. |

Voice keys are read on the server only, never prefixed with `NEXT_PUBLIC_`, and never committed. Without them the app runs and says the voice key is not set.

## Tests

```bash
npm run check       # lint, types, unit and integration tests (needs npm run db:local)
npm run test:e2e    # production build + Playwright on desktop and mobile
```

They cover the readiness scenario (covered, 20 g short, the what-if, covered again after a tin, missing estimates,
cancelled appointments), the original stock arithmetic, atomic multi-product saves, retries and double clicks,
concurrent saves, session isolation, every voice fixture, and a fake voice engine (malformed, unavailable, crashing
and slow providers). They do not test real speech; `npm run test:e2e:voice` does, with the keys from `.env.local` (three spoken journeys through a fake microphone: the demo video, the PRD golden path and the handover acceptance test; see `tests/e2e/voice-live.spec.ts`).

[CI](.github/workflows/ci.yml) runs all of them on every push and pull request, plus a Docker boot with no keys.

## Project structure

| Folder | What it holds |
|---|---|
| `app/` | Landing page (`/`), salon screens in `app/(app)/` (`/demo`, `/entry`, `/plan`, `/todo`, `/stock`, `/activity`, `/ask`), API routes in `app/api/` |
| `components/` | Screens' building blocks, grouped by feature |
| `lib/ledger/` | Transactions: units, validation, atomic commit, corrections |
| `lib/analytics/` | Readiness, plan editing, order levels, Things to do, money summary, answers |
| `lib/demo/` | Sample salon, the canonical readiness scenario, per-visitor sessions, reset |
| `lib/integrations/` | Voice adapter and the two plug points for the voice package |
| `packages/contracts/` | Voice contract (v1.0 frozen, v1.1 adds readiness questions, v1.2 adds bookings, recipes and undo) and its runtime schema |
| `packages/voice/` | Satish's voice package |
| `db/` | Drizzle schema and SQL migrations |
| `fixtures/` | Voice test data, sample catalogue, readiness scenario and captured app results |
| `tests/` | Unit, integration (real PostgreSQL) and Playwright tests |
| `scripts/` | Local database, migrations, fixture export, workbook build |
| `docs/` | Pitch deck, concept film and subtitles, pitch scripts, readiness workbook, voice brief, screenshots |
| `video/product-demo/` | Source of the one-minute product demo: live-site capture, overlays, edit and mix |

Stack: Next.js 16, TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL (Supabase in production), Vercel.

## Voice

The voice package lives in `packages/voice/` and connects through two files:
`lib/integrations/voice-engine.ts` (server) and `lib/integrations/voice-client.ts` (browser).
How it works, error codes, measured accuracy, cost and known limits: [packages/voice/README.md](packages/voice/README.md).

### Voice commands

Every change goes to a review screen first and is saved only after **Confirm and save**. Questions are answered straight away and change nothing.

| Say | What happens |
|---|---|
| "Priya used 40 grams of bleach powder for service 218." | Usage entry (several products in one sentence are fine) |
| "We received one tin of bleach powder." / "We received two litres of developer." | Delivery; packs and litres convert to the product's unit |
| "We threw away 50 ml of toner because it spilled." | Waste entry with its reason |
| "On service 218, change developer from 60 to 50 ml." | Correction; the original entry is kept |
| "Undo the last stock update." | Adds an undo entry for the newest stock entry not yet undone; refused if a balance would go below zero |
| "Add three hair-colour bookings tomorrow at 11 AM, 2 PM and 5 PM." | Bookings with their exact date and time in salon time. A bare 1 to 8 means afternoon or evening |
| "Cancel the 2 PM appointment." / "Cancel service 219." | Cancels exactly one booked appointment; stock does not change |
| "Hair colour needs 60 g colour and 90 ml developer." | Sets how much one appointment of that service uses; other products keep their estimates |
| "Are we ready for tomorrow?" / "What are we short of?" | Tomorrow's readiness |
| "Which bookings are at risk tomorrow?" | Names each booking that needs a short product, and by how much |
| "Can we take one more lightening appointment?" | What-if; nothing is booked |
| "What should I order?" / "What should I do?" | Order advice and next steps |
| "How much Mocha 5.3 is left?" / "Which products cost the most this week?" / "What was wasted recently?" | Stock, cost and waste answers |
| "What changed today?" | Today's stock entries, undos, bookings, cancellations and recipe changes, newest first |
The original integration brief is kept for reference in [docs/SATISH_HANDOVER.md](docs/SATISH_HANDOVER.md).

## Deployment

Production runs on Vercel (functions in Mumbai; the build applies migrations) with Supabase PostgreSQL.
Set `DATABASE_URL` (transaction pooler) and `MIGRATION_DATABASE_URL` (session pooler) in Vercel, then deploy from an
up-to-date `main` with `npx vercel deploy --prod` (the Vercel project is deployed from the CLI, not on every push). Row-level security is on for every table, so Supabase's public REST API exposes nothing.

## Submission materials

- **Pitch deck:** [docs/BoloStock_Pitch_Deck.pdf](docs/BoloStock_Pitch_Deck.pdf)
- **Pitch scripts (30 s, 60 s, 2 min):** [docs/pitch-scripts.md](docs/pitch-scripts.md)
- **Readiness workbook:** [docs/BoloStock_Readiness_Check.xlsx](docs/BoloStock_Readiness_Check.xlsx). Its formulas recompute the scenario and
  compare it with results captured from the app. It does not connect to the live database. Rebuild: `python3 scripts/build-readiness-workbook.py`.
- **Concept film:** https://youtu.be/c59tmuXOZ-Y · file: [docs/BoloStock_Round2_Demo.mp4](docs/BoloStock_Round2_Demo.mp4) · subtitles: [docs/BoloStock_Round2_Subtitles.srt](docs/BoloStock_Round2_Subtitles.srt).
  Recorded before live voice was merged, so the entries on screen are typed; every number shown comes from the live app.
- **Product demo (1 min):** file: [docs/BoloStock_Demo_60s.mp4](docs/BoloStock_Demo_60s.mp4) · captions: [.vtt](docs/BoloStock_Demo_60s.vtt), [.srt](docs/BoloStock_Demo_60s.srt) · transcript: [docs/BoloStock_Demo_60s_transcript.txt](docs/BoloStock_Demo_60s_transcript.txt).
  Recorded on the live site: four spoken commands in Hasmitha's own voice, played into the app's microphone ("Add three hair colour appointments for tomorrow." with the times picked on screen, "Do I have enough stock for tomorrow?", "We used 40 grams of bleach powder.", "What should I order tomorrow?"). Narration is a separate AI voice. Source and how to re-render: [video/product-demo/](video/product-demo/README.md).

## Team and licence

| Name | |
|---|---|
| Hasmitha Rangaswamy | Student, Mesa School of Business |
| Sathish Babu | Student, Mesa School of Business |
| Sai Darshan | Business Analyst, Jar Gold |

MIT licence, see [LICENSE](LICENSE).
Saluna Studio, its people and its figures are fictional.
