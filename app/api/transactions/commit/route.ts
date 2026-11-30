import { z } from "zod";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { commitDraft } from "@/lib/ledger/commit";

const body = z.object({ draftId: z.string().uuid(), idempotencyKey: z.string().min(8).max(100) });

/** Step 2 of 2. Saves a confirmed, re-validated draft atomically. Safe to retry with the same key. */
export async function POST(request: Request) {
  return handle(async () => {
    const { draftId, idempotencyKey } = body.parse(await readJson(request));
    const session = await getCurrentSession();
    return commitDraft(getDb(), session.id, draftId, idempotencyKey);
  });
}
