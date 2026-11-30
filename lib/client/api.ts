"use client";

export type ClientError = { code: string; message: string; saved: false; details?: unknown };
export type ClientResult<T> = { ok: true; data: T } | { ok: false; error: ClientError };

const NETWORK: ClientError = {
  code: "NETWORK_ERROR",
  message: "We couldn't reach BoloStock. Nothing was saved. Check your connection and try again.",
  saved: false,
};

/** JSON request to a BoloStock API route. Never throws: network and server failures come back as errors. */
export async function api<T>(url: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<ClientResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      cache: "no-store",
      signal: init?.signal,
    });
  } catch {
    return { ok: false, error: NETWORK };
  }
  try {
    const json = (await response.json()) as ClientResult<T>;
    if (json && typeof json === "object" && "ok" in json) return json;
  } catch {
    // fall through
  }
  return {
    ok: false,
    error: { code: `HTTP_${response.status}`, message: "Something went wrong on our side. Nothing was saved. Please try again.", saved: false },
  };
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `commit-${crypto.randomUUID()}`;
  return `commit-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
