import "server-only";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { SESSION_COOKIE, SESSION_TTL_DAYS, ensureSession, isValidToken, newSessionToken, type DemoSession } from "./session";

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_TTL_DAYS * 86_400,
  };
}

/**
 * The visitor's demo session for the current request.
 * `proxy.ts` guarantees an opaque token cookie on every page and API request.
 * The session is never taken from a request body or query string.
 */
export async function getCurrentSession(): Promise<DemoSession> {
  const jar = await cookies();
  let token = jar.get(SESSION_COOKIE)?.value;
  if (!isValidToken(token)) {
    // Fallback for requests that bypassed the proxy. Only route handlers can set cookies.
    token = newSessionToken();
    try {
      jar.set(SESSION_COOKIE, token, sessionCookieOptions(process.env.NODE_ENV === "production"));
    } catch {
      // Server components cannot set cookies; the proxy normally prevents reaching this.
    }
  }
  return ensureSession(getDb(), token);
}
