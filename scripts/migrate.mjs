// Applies Drizzle SQL migrations from db/migrations.
// Safe to run on every start: a PostgreSQL advisory lock serialises concurrent
// runners (several containers or serverless builds) and applied migrations are skipped.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(here, "../db/migrations");
const url = process.env.DATABASE_URL;

if (!url) {
  console.error("DATABASE_URL is not set. Set it to a PostgreSQL connection string before running migrations.");
  process.exit(1);
}

const ssl = /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined;
const client = new pg.Client({ connectionString: url, ssl });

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
