// Starts a throwaway local PostgreSQL server for development and tests when
// Docker is not available. Uses the official PostgreSQL binaries shipped by
// the `embedded-postgres` package. Never used in production.
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
// Keep the data outside the repo. The dev server watches the project folder, and database
// writes inside it make every page load trigger a full reload.
const dataDir = path.resolve(process.env.LOCAL_PG_DIR ?? path.join(os.homedir(), ".bolostock", "postgres"));
mkdirSync(path.dirname(dataDir), { recursive: true });
const oldDataDir = path.resolve(".data/postgres");
// One-time move of data created by older versions of this script (it used <repo>/.data/postgres).
if (!process.env.LOCAL_PG_DIR && existsSync(path.join(oldDataDir, "PG_VERSION")) && !existsSync(dataDir)) {
  if (existsSync(path.join(oldDataDir, "postmaster.pid"))) {
    console.error(`An older local PostgreSQL may still be running from ${oldDataDir}. Stop it, then run this again to move its data to ${dataDir}.`);
    process.exit(1);
  }
  try {
    renameSync(oldDataDir, dataDir);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    cpSync(oldDataDir, dataDir, { recursive: true });
    rmSync(oldDataDir, { recursive: true, force: true });
  }
  console.log(`Moved local data from ${oldDataDir} to ${dataDir}`);
}
// Loaded after the checks above: it installs exit hooks that complain about early process.exit calls.
const { default: EmbeddedPostgres } = await import("embedded-postgres");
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
