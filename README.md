# BoloStock

**Voice-first stock tracking for small businesses. Say what you used. BoloStock keeps the records and tells you what to do next.**

*Bolo* means "speak" in Hindi.

**Live demo:** https://bolostock.vercel.app · **Release:** [v0.1.0-beta.1](https://github.com/Hasmitha0498/bolostock/releases) · Built for Scaler × Wispr Flow: *India Runs on Voice* (Livelihoods and small business)

![BoloStock landing page](docs/images/landing.jpg)

## The problem

In a salon, workshop or hotel, many people take small amounts from the same shelf all day.
Nobody stops to fill in a stock form, so records drift, orders come too late or too big,
waste goes unnoticed and nobody knows what a service really costs.

## What BoloStock does today

This beta proves the idea end to end with **Saluna Studio**, a fictional salon (all data is sample data):

- **Record stock in one sentence:** usage, deliveries and waste, several products at once. Packs convert from the catalogue (2 tubes × 100 g = 200 g).
- **Check before saving:** every entry is shown back for confirmation, and unusual amounts are flagged ("6× more than usual, is 400 g right?").
- **One trusted ledger:** PostgreSQL, atomic saves, no double saves on retry, corrections that keep the original.
- **Know what to do:** time to order (from real usage and supplier lead time), money that needs a look (waste and slow stock in ₹), services with nothing recorded, product cost per service.
- **Ask in plain words:** "What should I order?", "How much Mocha 5.3 is left?". Answers come from the ledger, never invented.

**Voice status:** voice capture and speech understanding are being built by teammate Satish as a separate package.
The app is fully wired for it (contract, adapter, UI states, tests). Until it is connected, the live demo says so honestly,
and visitors type an entry or start from a ready example, which goes through exactly the same checks.

![Saved screen: what was recorded, what changed, what it means](docs/images/saved.jpg)

## Try the demo (2 minutes)

1. Open https://bolostock.vercel.app and choose **Open the salon demo**. Home shows 10 products, 4 things to do and ₹7,900 that needs a look.
2. **Make an entry** → tap *"Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218."*
3. **Check this entry**, then **Confirm and save**: Mocha 830 g → **790 g**, Developer 3,000 ml → **2,940 ml**, service 218 cost **₹414**, Mocha now **Time to order** (790 g is below 70 g/day × 10 days + 100 g = 800 g), and "Service 218, nothing recorded" clears.
4. **Activity** → open the entry → **Correct this amount**: developer 60 → 50 ml gives **2,950 ml** and **₹405**, with the original kept.
5. Tap the example *"We received two tubes of Mocha 5.3"*: **990 g**, and the order warning clears.
6. **Ask**: "What should I order?". **Reset demo** restores the sample salon for you only.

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
Starting balances are never stored; they come from an opening entry plus 30 days of sample history
(Mocha 5.3: 1,320 g opening, 490 g used over 7 days, 830 g at demo start). Row-level security blocks Supabase's public REST API.

## Architecture

```
Voice package (Satish)  →  lib/integrations/voice.ts  →  prepareDraft()  →  Review  →  commitDraft()  →  Ledger  →  Insights
   records, transcribes,      schema check, catalogue      validates,        person      atomic,             PostgreSQL   order, waste,
   returns a typed command    context, safe errors         prices, no save   confirms    idempotent                       cost, answers
```

| Folder | What it holds |
|---|---|
| `app/` | Landing page (`/`), salon screens in `app/(app)/` (`/demo`, `/entry`, `/stock`, `/todo`, `/activity`, `/ask`) and API routes in `app/api/` |
| `lib/ledger/` | Transaction engine: units, validation, atomic commit, corrections |
| `lib/analytics/` | Order levels, Things to do, money summary, dashboard, answers |
| `lib/demo/` | Sample salon, per-visitor sessions, reset |
| `lib/integrations/` | Voice adapter and the two plug points for the voice package |
| `packages/contracts/` | Frozen voice contract (`voice.ts`) and runtime schema |
| `db/` | Schema and migrations |
| `tests/` | Unit, integration (real PostgreSQL) and Playwright end-to-end tests |

Stack: Next.js 16, TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL (Supabase in production), Vercel.

## Tests

```bash
npm run check       # lint, types, 41 unit and integration tests (needs npm run db:local)
npm run test:e2e    # production build + Playwright: golden path, correction and receipt, safety and isolation, landing page
```

The tests cover the PRD arithmetic, atomic multi-product saves, retries and double clicks, concurrent saves, session isolation,
every voice fixture, and a fake voice engine (malformed output, unavailable, crashing and slow providers). They do not test real speech.

## Voice integration (for Satish)

The voice package lives in `packages/voice/` and must export `createVoiceRecorder`, `interpretAudio`, `interpretText`
and `getVoiceAvailability` (optionally `speakText`), returning the frozen `VoiceInterpretationV1` contract.
Connecting it takes two import lines: `lib/integrations/voice-engine.ts` (server) and `lib/integrations/voice-client.ts` (browser).
The voice package never writes stock: the website validates, the person confirms, the ledger saves.

Full steps, test data and the acceptance checklist: [docs/SATISH_HANDOVER.md](docs/SATISH_HANDOVER.md) and [packages/voice/README.md](packages/voice/README.md).

## Deployment

Production runs on Vercel (`vercel.json`: functions in Mumbai, build runs migrations) with Supabase PostgreSQL.
Set `DATABASE_URL` (transaction pooler) and `MIGRATION_DATABASE_URL` (session pooler) in Vercel, then run `npx vercel deploy --prod`.

## Demo video and pitch

- **Pitch deck:** [BoloStock_Round2_Pitch_Deck.pdf](pitch-deck/BoloStock_Round2_Pitch_Deck.pdf) (13 pages).
- **Demo video (draft, 1:50):** [BoloStock_Round2_v5.mp4](bolostock-video/output/BoloStock_Round2_v5.mp4). App screens in this cut were recorded with typed entries; the YouTube link will be added once the final cut with real voice is published.

## Licence

MIT. See [LICENSE](LICENSE). The sample salon, its people and figures are fictional.
