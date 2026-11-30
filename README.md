# BoloStock

**Are we ready for tomorrow? Say what you used, and BoloStock tells you whether your stock can cover the services you've booked.**

Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business.

*Bolo* means "speak" in Hindi.

**Live demo:** https://bolostock.vercel.app · **Release:** [v0.2.0-beta.1](https://github.com/Hasmitha0498/bolostock/releases) · Built for Scaler × Wispr Flow: *India Runs on Voice* (Livelihoods and small business)

![BoloStock landing page](docs/images/landing.jpg)

## The problem

In a salon, workshop or hotel, many people take small amounts from the same shelf all day.
Nobody stops to fill in a stock form, so records drift, orders come too late or too big,
waste goes unnoticed, and the owner finds out a product has run short when the customer is already in the chair.

## What BoloStock does today

This beta proves the idea end to end with **Saluna Studio**, a fictional salon (all data is sample data):

- **Are we ready for tomorrow?** Home compares what tomorrow's booked services need (appointments × the salon's own estimate per service) with recorded stock, and says *Looks covered* or *Needs attention*, with the gap in grams.
- **Tomorrow's plan:** every product the plan needs, how the numbers were worked out, plain next steps (check the shelf, the supplier's lead time, review appointments), a **what-if** ("Can we take one more lightening appointment?") that books nothing, and simple editing of appointments and per-service estimates.
- **Record stock in one sentence:** usage, deliveries and waste, several products at once. Packs convert from the catalogue (2 tubes × 100 g = 200 g).
- **Check before saving:** every entry is shown back for confirmation, and unusual amounts are flagged ("6× more than usual, is 400 g right?").
- **One trusted ledger:** PostgreSQL, atomic saves, no double saves on retry, corrections that keep the original.
- **Know what to do:** time to order (from real usage and supplier lead time), money that needs a look (waste and slow stock in ₹), services with nothing recorded, product cost per service.
- **Ask in plain words:** "Are we ready for tomorrow?", "Can we take one more lightening appointment?", "What should I order?". Answers come from the ledger, never invented.

**Voice status:** voice capture and speech understanding are being built by teammate Satish as a separate package.
The app is fully wired for it (contract, adapter, UI states, tests). Until it is connected, the live demo says so honestly,
and visitors type an entry or start from a ready example, which goes through exactly the same checks.

![Home: are we ready for tomorrow?](docs/images/dashboard.jpg)

![Saved screen: one entry, and tomorrow's plan changes](docs/images/saved.jpg)

## Try the demo (2 minutes)

The canonical scenario (`lib/demo/scenario.ts`), checked by tests and by the [readiness workbook](docs/BoloStock_Readiness_Check.xlsx):

| Step | Bleach recorded | Tomorrow needs | Result |
|---|---|---|---|
| Start | 120 g | 2 lightening × 50 g = 100 g | Looks covered, 20 g to spare |
| "Priya used 40 grams of bleach powder for service 218." | 80 g | 100 g | Needs attention, about 20 g short |
| What-if: one more lightening appointment | 80 g | 150 g | About 70 g short (nothing booked) |
| "We received one tin of bleach powder." (1 × 500 g) | 580 g | 100 g | Looks covered again |

1. Open https://bolostock.vercel.app and choose **Open the salon demo**. Home asks *Are we ready for tomorrow?*: 2 lightening appointments, 100 g needed, 120 g recorded.
2. **Make an entry** → tap *"Priya used 40 grams of bleach powder for service 218."* → **Check this entry** → **Confirm and save**. Bleach 120 g → **80 g**, service cost **₹112**, and the saved screen says **This also changes tomorrow's plan: about 20 g short**.
3. **See tomorrow's plan**: the gap, how it was worked out, what to do, and **What if we add one more lightening?** (150 g needed, about 70 g short).
4. **Make an entry** → *"We received one tin of bleach powder."* → **580 g**, tomorrow looks covered again.
5. The earlier journey still works: *"Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218."* gives Mocha 830 g → 790 g, ₹414, and a correction from 60 to 50 ml gives ₹405 with the original kept.
6. **Reset demo** restores the sample salon for you only.

![Tomorrow's plan: what to do and a what-if](docs/images/plan.jpg)

Every visitor gets an isolated copy of the salon. All numbers are calculated by the ledger, not animated between fixed states.

## Run locally

Needs Node.js 20.9+ and npm.

```bash
npm install
npm run db:local          # throwaway PostgreSQL on :54329 (leave running), or use any PostgreSQL
echo "DATABASE_URL=postgres://bolostock:bolostock@localhost:54329/bolostock" > .env.local
npm run db:migrate
npm run dev               # http://localhost:3000
```

In development, a clearly labelled **development simulator** on Make an entry replays the voice contract fixtures. It is not speech recognition and is off in production.

### Docker

```bash
docker compose up --build   # http://localhost:3000
```

Starts PostgreSQL 17, applies migrations and serves the production build. No `.env` file or API keys needed.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection. Add `?sslmode=require` for managed hosts. |
| `MIGRATION_DATABASE_URL` | No | Session connection for migrations (Supabase session pooler). Defaults to `DATABASE_URL`. |
| `DATABASE_POOL_MAX` | No | Connections per server instance (default 5). |
| `VOICE_SIMULATOR` | No | `on`/`off`. Default: on in development, off in production. |

Voice provider keys belong to the voice package, are read on the server only and are never committed.

### Database

Drizzle ORM schema in `db/schema.ts`, SQL migrations in `db/migrations/` (`npm run db:migrate`, safe to run repeatedly).
Sample data is **not** seeded globally: each visitor's session gets its own copy, derived from `lib/demo/fixture.ts`.
Tomorrow's plan uses the `services` table (booked or cancelled appointments with a time and service type) and
`service_material_requirements` (the salon's estimate of each product per appointment of a service type). These are planning
estimates, not measurements, and the app says so.
Starting balances are never stored; they come from an opening entry plus 30 days of sample history
(Mocha 5.3: 1,320 g opening, 490 g used over 7 days, 830 g at demo start). Row-level security blocks Supabase's public REST API.

## Architecture

```
Voice package (Satish)  →  lib/integrations/voice.ts  →  prepareDraft()  →  Review  →  commitDraft()  →  Ledger  →  Readiness + insights
   records, transcribes,      schema check, catalogue      validates,        person      atomic,             PostgreSQL   tomorrow's needs vs stock,
   returns a typed command    context, safe errors         prices, no save   confirms    idempotent                       order, waste, cost, answers
```

| Folder | What it holds |
|---|---|
| `app/` | Landing page (`/`), salon screens in `app/(app)/` (`/demo`, `/entry`, `/plan`, `/stock`, `/todo`, `/activity`, `/ask`) and API routes in `app/api/` |
| `lib/ledger/` | Transaction engine: units, validation, atomic commit, corrections |
| `lib/analytics/` | Tomorrow's readiness (`readiness.ts`), plan editing (`plan.ts`), order levels, Things to do, money summary, answers |
| `lib/demo/` | Sample salon, canonical readiness scenario, per-visitor sessions, reset |
| `lib/integrations/` | Voice adapter and the two plug points for the voice package |
| `packages/contracts/` | Voice contract v1.0 (frozen) and v1.1 (readiness questions) with runtime schema |
| `db/` | Schema and migrations |
| `tests/` | Unit, integration (real PostgreSQL) and Playwright end-to-end tests |

Stack: Next.js 16, TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL (Supabase in production), Vercel.

## Tests

```bash
npm run check       # lint, types, 49 unit and integration tests (needs npm run db:local)
npm run test:e2e    # production build + Playwright: golden path, correction and receipt, safety and isolation, landing page, readiness journey
```

The tests cover the readiness scenario (covered → 20 g short → what-if 70 g short → covered after a tin, cancelled appointments, missing estimates, what-ifs that change nothing), the PRD arithmetic, atomic multi-product saves, retries and double clicks, concurrent saves, session isolation,
every voice fixture, and a fake voice engine (malformed output, unavailable, crashing and slow providers). They do not test real speech.

## Voice integration (for Satish)

The voice package lives in `packages/voice/` and must export `createVoiceRecorder`, `interpretAudio`, `interpretText`
and `getVoiceAvailability` (optionally `speakText`), returning `VoiceInterpretationV1` (frozen) or `VoiceInterpretationV1_1`. Version 1.1 is a backward-compatible extension that only adds
readiness question kinds (`TOMORROW_READINESS`, `SERVICE_CAPACITY` with `serviceType` and `count`, `MATERIAL_SHORTAGE`, `RECOMMENDED_ACTION`); every v1.0 message is still accepted.
Connecting it takes two import lines: `lib/integrations/voice-engine.ts` (server) and `lib/integrations/voice-client.ts` (browser).
The voice package never writes stock: the website validates, the person confirms, the ledger saves.

Full steps, test data and the acceptance checklist: [docs/SATISH_HANDOVER.md](docs/SATISH_HANDOVER.md) and [packages/voice/README.md](packages/voice/README.md).

## Deployment

Production runs on Vercel (`vercel.json`: functions in Mumbai, build runs migrations) with Supabase PostgreSQL.
Set `DATABASE_URL` (transaction pooler) and `MIGRATION_DATABASE_URL` (session pooler) in Vercel, then run `npx vercel deploy --prod`.

## Demo video and pitch

- **Pitch deck:** [BoloStock_Round2_Pitch_Deck.pdf](pitch-deck/BoloStock_Round2_Pitch_Deck.pdf).
- **Pitch scripts (30 s, 60 s, 2 min):** [docs/pitch-scripts.md](docs/pitch-scripts.md).
- **Readiness workbook:** [docs/BoloStock_Readiness_Check.xlsx](docs/BoloStock_Readiness_Check.xlsx). Excel formulas recompute the scenario and compare it with results captured from the app (`fixtures/readiness-app-results.json`). It does not connect to the live database. Rebuild with `python3 scripts/build-readiness-workbook.py` (needs `openpyxl` and `pycel`).
- **Demo video (draft):** [BoloStock_Round2_v5.mp4](bolostock-video/output/BoloStock_Round2_v5.mp4). App screens in this cut were recorded with typed entries; the YouTube link will be added once the final cut with real voice is published.

## Licence

MIT. See [LICENSE](LICENSE). The sample salon, its people and figures are fictional.
