import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { SEED_VERSION } from "./fixture";
import { clearSessionData, seedSession } from "./seed";

export const SESSION_COOKIE = "bolostock_session";
export const SESSION_TTL_DAYS = 7;
const TOUCH_INTERVAL_MS = 10 * 60 * 1000;

export type DemoSession = { id: string; createdAt: Date; seededAt: Date; expiresAt: Date };

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function isValidToken(token: string | undefined | null): token is string {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function expiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
}

function toSession(row: typeof s.demoSessions.$inferSelect): DemoSession {
  return { id: row.id, createdAt: row.createdAt, seededAt: row.seededAt, expiresAt: row.expiresAt };
}

/**
 * Resolves the visitor's isolated demo session from their opaque cookie token,
 * creating and seeding a fresh Saluna Studio copy on first visit.
 * The token itself is never stored, only its SHA-256 hash.
 */
export async function ensureSession(db: Db, token: string, now = new Date()): Promise<DemoSession> {
  if (!isValidToken(token)) throw new Error("Invalid session token");
  const tokenHash = hashToken(token);

  const [existing] = await db.select().from(s.demoSessions).where(eq(s.demoSessions.tokenHash, tokenHash)).limit(1);
  if (existing) {
    if (existing.expiresAt.getTime() <= now.getTime() || existing.seedVersion !== SEED_VERSION) {
      return resetSession(db, existing.id, now);
    }
    if (now.getTime() - existing.lastActiveAt.getTime() > TOUCH_INTERVAL_MS) {
      await db
        .update(s.demoSessions)
        .set({ lastActiveAt: now, expiresAt: expiry(now) })
        .where(eq(s.demoSessions.id, existing.id));
    }
    return toSession(existing);
  }

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(s.demoSessions)
      .values({ tokenHash, seedVersion: SEED_VERSION, createdAt: now, seededAt: now, lastActiveAt: now, expiresAt: expiry(now) })
      .onConflictDoNothing({ target: s.demoSessions.tokenHash })
      .returning();
    if (row) await seedSession(tx, row.id, now);
    return row ?? null;
  });

  if (created) {
    void cleanupExpiredSessions(db, now).catch(() => {});
    return toSession(created);
  }
  // Another request created this session at the same moment. Its insert has committed by now.
  const [raced] = await db.select().from(s.demoSessions).where(eq(s.demoSessions.tokenHash, tokenHash)).limit(1);
  if (!raced) throw new Error("Could not create the demo session");
  return toSession(raced);
}

/** Restores the original sample salon for this session only. Other visitors are unaffected. */
export async function resetSession(db: Db, sessionId: string, now = new Date()): Promise<DemoSession> {
  return db.transaction(async (tx) => {
    // Serialise with any commit running for this session.
    await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR UPDATE`);
    await clearSessionData(tx, sessionId);
    await seedSession(tx, sessionId, now);
    const [row] = await tx
      .update(s.demoSessions)
      .set({ seedVersion: SEED_VERSION, seededAt: now, lastActiveAt: now, expiresAt: expiry(now) })
      .where(eq(s.demoSessions.id, sessionId))
      .returning();
    return toSession(row);
  });
}

/** Removes a few abandoned sessions at a time. Active sessions are never touched. */
export async function cleanupExpiredSessions(db: Db, now = new Date()): Promise<number> {
  const result = await db.execute(
    sql`DELETE FROM demo_sessions WHERE id IN (SELECT id FROM demo_sessions WHERE expires_at < ${now.toISOString()} LIMIT 20)`,
  );
  return result.rowCount ?? 0;
}
