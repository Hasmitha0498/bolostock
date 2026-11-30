import { randomBytes } from "node:crypto";
import { closeDb, getDb } from "@/lib/db/client";
import { ensureSession } from "@/lib/demo/session";
import { getBalances, loadCatalog } from "@/lib/ledger/catalog";

export const db = () => getDb();

export async function newSession(now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const session = await ensureSession(getDb(), token, now);
  return { token, session };
}

export async function balance(sessionId: string, code: string): Promise<string> {
  const catalog = await loadCatalog(getDb(), sessionId);
  const p = catalog.find((x) => x.code === code)!;
  return ((await getBalances(getDb(), sessionId, [p.id])).get(p.id) ?? 0).toString();
}

export function key() {
  return `test-${randomBytes(8).toString("hex")}`;
}

export { closeDb };
