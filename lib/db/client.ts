import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@/db/schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything that can run queries: the pool-backed db or an open transaction. */
export type DbLike = Db | Tx;

export class ConfigurationError extends Error {
  readonly code = "DATABASE_NOT_CONFIGURED";
}

const globalForDb = globalThis as unknown as { __bolostockPool?: pg.Pool; __bolostockDb?: Db };

function createPool(): pg.Pool {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new ConfigurationError(
      "DATABASE_URL is not set. BoloStock needs a PostgreSQL database. See README.md for setup.",
    );
  }
  const ssl = /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined;
  return new pg.Pool({
    connectionString: url,
    ssl,
    // Serverless friendly: small pool, short idle time.
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
  });
}

export function getDb(): Db {
  if (!globalForDb.__bolostockDb) {
    const pool = createPool();
    globalForDb.__bolostockPool = pool;
    globalForDb.__bolostockDb = drizzle(pool, { schema });
  }
  return globalForDb.__bolostockDb;
}

/** Test helper: close the shared pool so the process can exit. */
export async function closeDb(): Promise<void> {
  await globalForDb.__bolostockPool?.end();
  globalForDb.__bolostockPool = undefined;
  globalForDb.__bolostockDb = undefined;
}
