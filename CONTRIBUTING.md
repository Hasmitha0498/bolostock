# Contributing to BoloStock

BoloStock is built by two people with a clear split:

| Area | Owner | Folders |
|---|---|---|
| Website, database, ledger, readiness, tests, deployment | Hasmitha Rangaswamy | everything except `packages/voice/` |
| Voice capture and speech understanding | Satish | `packages/voice/` and the two plug points in `lib/integrations/` |

## How changes land

1. Work on a branch, never directly on `main`.
2. Open a pull request into `main`. The template lists what to check.
3. CI must be green before merging: lint, types, unit and integration tests on PostgreSQL,
   end-to-end journeys on a production build, and a Docker boot with no `.env` file.
4. After merging, the website owner deploys `main` with `npx vercel deploy --prod` and checks the demo journey on https://bolostock.vercel.app.

`main` is protected: changes land only through a pull request with both CI checks green, one approving review
and all review conversations resolved. Force pushes and branch deletion are blocked.

## Rules

- **No secrets in git.** Keys live in Vercel environment variables (server only, never `NEXT_PUBLIC_`).
  `.env.example` holds variable names only.
- **The voice contract is shared.** `packages/contracts/voice.ts` v1.0 is frozen and v1.1 only adds readiness
  questions. Change it only when both owners agree, and keep every older message valid.
- **Voice proposes, the person confirms, the ledger decides.** The voice package never writes stock,
  calculates cost or invents a product or number.
- **No hardcoded results.** Every number on screen comes from the ledger. Sample data is labelled as sample data.
- **Plain, honest copy.** Simple spoken English, no em dashes, no claims the product can't back up
  (for example, never say voice works where it isn't connected).

## Useful commands

```bash
npm run db:local     # throwaway PostgreSQL on :54329 (leave running)
npm run dev          # http://localhost:3000
npm run check        # lint, types, unit and integration tests
npm run test:e2e     # production build + Playwright
npm run test:e2e:voice   # live voice journeys with real keys from .env.local (costs a few paise)
npm run voice:fixtures   # regenerate the voice test data from the sources of truth
```
