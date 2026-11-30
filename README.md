# BoloStock

**Your stock, made simple.** Say it. Track it. Know what to do next.

BoloStock is a voice-first stock tracking and business intelligence app for businesses where
several people use, receive and throw away shared products. This build demonstrates one
industry completely: **Saluna Studio**, a fictional salon. All names, stock and history are
sample data and are labelled as such in the app.

> Voice proposes an action. BoloStock validates, confirms, saves and calculates it.
> The PostgreSQL ledger is the only source of truth.

Built for Scaler × Wispr Flow: *India Runs on Voice*, Round 2 (Livelihoods and small business).
Live speech comes from Satish's voice package (`packages/voice`), which plugs in through one
adapter. Until then the app says plainly that live voice is not connected and everything else works.

---

## Run it

### Option A: Docker (no `.env`, no keys)

```bash
docker compose up --build
```

Open http://localhost:3000 for the overview, then **Open the salon demo** (`/demo`). Compose starts PostgreSQL 17, applies migrations, and serves the
production build. Each browser gets its own copy of the sample salon. Optional:
`VOICE_SIMULATOR=on docker compose up --build` shows the labelled development simulator.

### Option B: local development without Docker

Needs Node.js 20.9+ (tested on 24) and npm.

```bash
npm install
```

```bash
npm run db:local
```

That starts a throwaway PostgreSQL on port 54329 (official binaries from the `embedded-postgres`
dev dependency, data in `.data/`). Leave it running, then in a second terminal:

```bash
echo "DATABASE_URL=postgres://bolostock:bolostock@localhost:54329/bolostock" > .env.local
```

```bash
npm run db:migrate
```

```bash
npm run dev
```

Open http://localhost:3000. Any PostgreSQL works: point `DATABASE_URL` at it instead.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. Add `?sslmode=require` for managed hosts. |
| `MIGRATION_DATABASE_URL` | No | Session connection for migrations (Supabase session pooler). Defaults to `DATABASE_URL`. |
| `DATABASE_POOL_MAX` | No | Connections per server instance. Default 5. |
| `VOICE_SIMULATOR` | No | `on` / `off`. Default: on in development, off in production. |
| Voice provider keys | No | Defined by `packages/voice`. Server side only, never `NEXT_PUBLIC_*`. |

See `.env.example`. No secrets are committed. Docker Compose uses development-only database defaults.

## Database and sample data

- PostgreSQL with Drizzle ORM. Schema: `db/schema.ts`. SQL migrations: `db/migrations/`.
- `npm run db:migrate` applies migrations (`scripts/migrate.mjs`). It takes a PostgreSQL advisory
  lock, so several containers or builds can run it at once safely.
- **Sample data is seeded per visitor, not globally.** On first visit the proxy gives the browser
  an opaque HTTP-only cookie; the server creates a `demo_sessions` row (only a SHA-256 hash of the
  token is stored) and copies the Saluna Studio baseline into it. Every query is scoped to that session.
- The baseline lives in `lib/demo/fixture.ts`. Starting balances are **never stored**: each product
  gets an opening-stock movement calculated so that opening + deliveries - use - waste equals the
  approved balance. Example: Mocha 5.3 opens at 1,320 g, then 60, 80, 70, 60, 90, 50, 80 g are used
  over the last 7 days (490 g, 70 g a day), leaving 830 g. Toner has 50 ml wasted ("Spilled", ₹100).
- History is placed relative to the visitor's first visit (India Standard Time), so "yesterday" is real.
- **Reset demo** restores the baseline for the current visitor only. Sessions expire after 7 days
  of inactivity and are cleaned up gradually.
- Quantities and money are `NUMERIC` columns and `decimal.js` in code. No floating point.

## The demo journey (golden path)

1. Open `/` for the one-page story (problem, why voice, how it works, what you get), then **Open the salon demo** (`/demo`): Saluna Studio, 10 products, **4 things to do** (Bleach powder to order, Service 218 with nothing recorded, Toner waste ₹100, Argan serum may be too much) and **₹7,900 of product needs a look**.
2. **Make an entry** (`/entry`). Live quantities: Mocha 5.3 830 g, Developer 20 vol 3,000 ml, Bleach 120 g, Toner 250 ml.
3. Speak (after voice integration) or, in development, press **Used for service 218** in the dev simulator:
   *"Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218."*
4. **Is this correct?** shows 40 g + 60 ml, product cost **₹414**, stock unchanged until you confirm.
5. **Confirm and save**: Mocha **830 g → 790 g**, Developer **3,000 ml → 2,940 ml**, service 218 **₹414**,
   and a new **Time to order** (790 g is below the 800 g reorder point: 70 g × 10 days + 100 g).
6. Correct developer from 60 to 50 ml (simulator **Correct developer on service 218**, or Activity →
   entry → *Correct this amount*): Developer **2,950 ml**, service cost **₹405**, original kept in history.
7. **Received two tubes**: review shows **2 tubes × 100 g = 200 g**; Mocha **990 g**, order warning clears.
8. **Things to do** and **Ask BoloStock** ("What should I order?") reflect the new records immediately.

Any other valid quantity works the same way; nothing is animated between fixed numbers.

## Architecture

One Next.js 16 (App Router, TypeScript strict) app owns screens, API routes and business logic.

```
app/                     landing page (/) and, in app/(app)/, the salon screens (/demo, /entry, /entry/review/[draftId], /entry/manual, /stock, /stock/[id],
                         /todo, /activity, /activity/[id], /ask) and API routes (app/api/...)
proxy.ts                 gives each browser an opaque session cookie
components/              layout, entry (state machine, review, success), insights, charts, inventory
lib/ledger/              the transaction engine: units, validation (prepareDraft), atomic commit
lib/analytics/           reorder rules, Things to do cards, dashboard, product views, question answers
lib/demo/                sample salon fixture, seeding, session isolation and reset
lib/integrations/        voice adapter (voice.ts) and the two plug points for Satish's package
packages/contracts/      FROZEN voice contract types (voice.ts) and runtime schema (voice-schema.ts)
packages/voice/          reserved for Satish's package (handoff brief in its README)
fixtures/voice/          voice command fixtures and the sample catalogue context
db/                      Drizzle schema and SQL migrations
tests/                   unit, integration (real PostgreSQL) and e2e (Playwright)
```

### Two-step transactions

1. **Prepare** (`POST /api/drafts/validate`, or `POST /api/voice/interpret`): resolve products against
   this session's catalogue (never trusting a browser-sent ID), convert units only by catalogue rules
   (tubes, bottles, tins; kg and litres; never g ↔ ml), check people, services and stock, calculate
   the preview and cost, and store a 30-minute draft. **Stock does not change.**
2. **Commit** (`POST /api/transactions/commit` with `draftId` + `idempotencyKey`): in one database
   transaction, lock the draft and the product rows, re-validate everything against the latest
   balances, write all lines together, and return before/after stock, costs and alert changes.
   Retries and double clicks return the same transaction. Two sessions can't touch each other's data.

Corrections are linked compensating movements (`CORRECT`) that keep the original entry and the unit
cost captured at the time. Balances, costs and charts attribute a correction to the entry it corrects.

### Intelligence rules (deterministic, no LLM)

- **Expected stock** = sum of confirmed ledger lines. Shown as expected, not as a physical count.
- **Average daily use** = recorded use over the last 7 full days ÷ 7. Needs use on 3 or more of those days.
- **Reorder point** = average daily use × supplier lead days + safety stock. Below it: *Time to order*.
  Without enough history: compare with the product's minimum stock and say so.
- **Suggested order** = average × (lead days + 14 days) + safety stock - stock, rounded up to whole packs. Shown as an estimate; never ordered.
- **Waste recorded**: only confirmed `WASTE` entries from the last 7 days, valued at saved unit cost.
- **You may have too much**: needs 30 days of history; stock at 4× or more of the last 30 days' use. Worded as a review suggestion.
- **Stock doesn't match**: only from a recorded physical count (table exists; count entry is not in this MVP).
- **Product cost** = used quantity × unit cost captured with each entry. Not profit.

## API

All responses are `{ ok: true, data }` or `{ ok: false, error: { code, message, saved: false } }`.
Inputs are validated with Zod. The session always comes from the HTTP-only cookie.

| Endpoint | Purpose |
|---|---|
| `GET /api/demo/bootstrap` | Create or resume the visitor's sample salon; summary and products |
| `POST /api/demo/reset` | Restore the baseline for this visitor only |
| `GET /api/products` | Products, units, packs, balances, status |
| `GET /api/products/[id]` | Product detail, 7-day use, reorder maths, history |
| `GET /api/dashboard` | Counts, priority card, stock health, spend, recent activity |
| `GET /api/activity?limit=&before=` | Confirmed entries, newest first |
| `GET /api/transactions/[id]` | Entry detail with corrections and current amounts |
| `POST /api/drafts/validate` | Prepare a draft (no stock change) |
| `POST /api/drafts/[id]/cancel` | Cancel an unsaved draft |
| `POST /api/transactions/commit` | Commit a confirmed draft atomically and idempotently |
| `POST /api/questions/answer` | `{ kind, productId?, period? }` answered from the ledger |
| `GET /api/voice/status` | `LIVE`, `SIMULATOR` or `UNAVAILABLE`, with a reason code; no credentials |
| `GET /api/voice/context` | Read-only catalogue context for recognition (no prices or balances) |
| `POST /api/voice/interpret` | Multipart `audio` or `{ transcript }` → voice package → schema check → draft or answer. `{ simulator: true, interpretation }` only when the simulator is on |

## Tests

```bash
npm run check
```

Runs ESLint, TypeScript, and the Vitest unit and integration suites. Integration tests use a real
PostgreSQL (`TEST_DATABASE_URL`, default `postgres://bolostock:bolostock@localhost:54329/bolostock_test`;
start it with `npm run db:local`).

```bash
npm run test:e2e
```

Builds the app and runs Playwright against the production server and the test database:
golden journey (desktop and mobile), correction and receipt, safety and isolation.
These drive the labelled development simulator. **They do not test speech recognition**; that
needs Satish's package.

## Live deployment

- **App:** https://bolostock.vercel.app (Vercel project `bolostock`, team `mesa-ai-track`, functions in `bom1` Mumbai).
- **Database:** Supabase project `BoloStock` (ref `iulexrvdswxnnwpyjlsb`, region `ap-south-1` Mumbai, PostgreSQL 17).

### How it is wired

| Vercel variable | Value | Why |
|---|---|---|
| `DATABASE_URL` | Supabase **transaction pooler**, port 6543, `?sslmode=require` | Serverless functions open many short connections |
| `MIGRATION_DATABASE_URL` | Supabase **session pooler**, port 5432, `?sslmode=require` | Migrations take a session-level advisory lock |

Both are stored as sensitive variables for Production and Preview. The build command is
`npm run vercel-build` (see `vercel.json`): it applies any new migrations, then runs `next build`.
Migration `0001` enables row-level security on every table with no policies, so Supabase's
public REST API (anon key) can't read or write BoloStock data. The server connects as the
table owner and is unaffected.

### Redeploying

```bash
npx vercel deploy --prod
```

Or connect the GitHub repo in Vercel (`npx vercel git connect`) to deploy on every push.
To use another Postgres host, set the same two variables (they can be the same URL on hosts without a pooler).

## Voice integration (Satish)

- Contract: `packages/contracts/voice.ts` and `packages/contracts/voice-schema.ts` (frozen v1).
- Server plug point: `lib/integrations/voice-engine.ts`. Browser plug point: `lib/integrations/voice-client.ts`.
- Adapter: `lib/integrations/voice.ts` (availability, catalogue context, schema check, routing to `prepareDraft()` or `answerQuestion()`; never commits).
- UI: `components/entry/mic-panel.tsx`, `components/entry/entry-machine.ts` (typed states), `components/voice/use-voice-entry.ts`.
- Handoff data: `fixtures/voice/voice-context.sample.json`, `fixtures/voice/voice-fixtures.json` (`npm run voice:fixtures`).
- Full brief: [`packages/voice/README.md`](packages/voice/README.md).

## Honest limits of this build

- Live speech is not part of this repository yet. The microphone says so; the typed entry and the
  development simulator use the same checks and ledger, and are labelled as what they are.
- Employees are demo identities, not authentication. Anyone with the link gets their own sample salon.
- Physical counts, returns, transfers and other industries are designed for in the schema but not built.
- No purchase orders, payments, billing or POS integration.
