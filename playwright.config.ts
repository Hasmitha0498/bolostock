import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
/** `npm run test:e2e:voice`: real Gnani + OpenRouter with keys from .env.local; runs only tests/e2e/voice-live.spec.ts. */
const LIVE_VOICE = process.env.E2E_LIVE_VOICE === "1";
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://bolostock:bolostock@localhost:54329/bolostock_test";

/**
 * End-to-end journeys against a production build backed by a real PostgreSQL database.
 * These drive the labelled development simulator. They do not test speech recognition.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `node scripts/migrate.mjs && npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}/api/voice/status`,
        timeout: 120_000,
        reuseExistingServer: false,
        env: {
          DATABASE_URL,
          VOICE_SIMULATOR: "on",
          NODE_ENV: "production",
          // Keyless by default, like CI, even if .env.local holds real keys. `npm run test:e2e:voice` keeps them.
          ...(LIVE_VOICE ? {} : { GNANI_API_KEY: "", OPENROUTER_API_KEY: "" }),
        },
      },
});
