import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "bolostock_session";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const MAX_AGE = 7 * 86_400;

function newToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Gives every browser an opaque, HTTP-only demo session token before any page
 * or API route runs, so each visitor gets an isolated copy of the sample salon.
 */
export function proxy(request: NextRequest) {
  const existing = request.cookies.get(SESSION_COOKIE)?.value;
  if (existing && TOKEN_PATTERN.test(existing)) return NextResponse.next();

  const token = newToken();
  request.cookies.set(SESSION_COOKIE, token);
  const headers = new Headers(request.headers);
  headers.set("cookie", request.cookies.toString());
  const response = NextResponse.next({ request: { headers } });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
