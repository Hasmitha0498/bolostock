// Applies Drizzle SQL migrations from db/migrations.
// Safe to run on every start: a PostgreSQL advisory lock serialises concurrent
// runners (several containers or serverless builds) and applied migrations are skipped.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { pgConnectionOptions } from "../lib/db/connection.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Local runs: read .env.local, then .env, the same files Next.js reads, so
// `npm run db:migrate` works without exporting DATABASE_URL first. Values
// already in the environment (Docker, Vercel, CI) always win; missing files are skipped.
for (const file of [".env.local", ".env"]) {
  try {
    if (typeof process.loadEnvFile === "function") process.loadEnvFile(path.resolve(process.cwd(), file));
  } catch {
    // No such file: nothing to load.
  }
}
const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(here, "../db/migrations");
// Migrations need a session connection (advisory locks). On Supabase use the session pooler
// or direct URL here, while the app itself can use the transaction pooler via DATABASE_URL.
const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;

if (!url) {
  console.error("DATABASE_URL is not set. Set it to a PostgreSQL connection string before running migrations.");
  process.exit(1);
}

const client = new pg.Client(pgConnectionOptions(url));

async function connectWithRetry(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await client.connect();
      return;
    } catch (error) {
      if (i === attempts) throw error;
      console.log(`Waiting for PostgreSQL (${i}/${attempts})...`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

await connectWithRetry();
try {
  await client.query("SELECT pg_advisory_lock(7262001)");
  await migrate(drizzle(client), { migrationsFolder });
  console.log("Database migrations are up to date.");
} finally {
  await client.query("SELECT pg_advisory_unlock(7262001)").catch(() => {});
  await client.end();
}
