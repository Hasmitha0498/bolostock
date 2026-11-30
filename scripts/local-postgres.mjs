// Starts a throwaway local PostgreSQL server for development and tests when
// Docker is not available. Uses the official PostgreSQL binaries shipped by
// the `embedded-postgres` package. Never used in production.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const dataDir = path.resolve(process.env.LOCAL_PG_DIR ?? ".data/postgres");
const databases = (process.env.LOCAL_PG_DATABASES ?? "bolostock,bolostock_test").split(",");

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "bolostock",
  password: "bolostock",
  port,
  persistent: true,
  onLog: () => {},
});

const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
for (const name of databases) {
  try {
    await pg.createDatabase(name);
  } catch {
    // already exists
  }
}
console.log(`Local PostgreSQL ready on postgres://bolostock:bolostock@localhost:${port}/ (${databases.join(", ")})`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
