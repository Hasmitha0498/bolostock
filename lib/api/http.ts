import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ConfigurationError } from "@/lib/db/client";
import { LedgerError } from "@/lib/ledger/commit";
import { VoiceError } from "@/lib/integrations/voice";

export type ApiError = { code: string; message: string; saved: false; details?: unknown };
export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export function ok<T>(data: T, status = 200) {
  return NextResponse.json<ApiResponse<T>>({ ok: true, data }, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(code: string, message: string, status: number, details?: unknown) {
  return NextResponse.json<ApiResponse<never>>(
    { ok: false, error: { code, message, saved: false, ...(details === undefined ? {} : { details }) } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

const MAX_JSON_BYTES = 64 * 1024;

export class RequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_JSON_BYTES) throw new RequestError("REQUEST_TOO_LARGE", "This request is too large.", 413);
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new RequestError("REQUEST_TOO_LARGE", "This request is too large.", 413);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new RequestError("INVALID_JSON", "The request could not be read.");
  }
}

/** Maps known errors to clear, safe responses. Internal details never reach the browser. */
export async function handle<T>(fn: () => Promise<Response | T>): Promise<Response> {
  try {
    const result = await fn();
    return result instanceof Response ? result : ok(result);
  } catch (error) {
    if (error instanceof ZodError) {
      return fail("INVALID_INPUT", "Some details are missing or not valid. Nothing was saved.", 400, {
        issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    if (error instanceof LedgerError) return fail(error.code, error.message, error.status, error.details);
    if (error instanceof VoiceError) return fail(error.code, error.message, error.status);
    if (error instanceof RequestError) return fail(error.code, error.message, error.status);
    if (error instanceof ConfigurationError) {
      return fail(error.code, "The database is not configured. Nothing was saved.", 503);
    }
    console.error("[api] unexpected error", error);
    return fail("SERVER_ERROR", "Something went wrong on our side. Nothing was saved. Please try again.", 500);
  }
}
