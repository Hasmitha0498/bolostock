import { z } from "zod";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { commitDraft } from "@/lib/ledger/commit";
import { getDraft } from "@/lib/ledger/prepare";
import { commitReversal } from "@/lib/ledger/reverse";
import { commitPlanDraft } from "@/lib/plan/commit";
import { draftKind } from "@/lib/plan/types";

const body = z.object({ draftId: z.string().uuid(), idempotencyKey: z.string().min(8).max(100) });

/**
 * Step 2 of 2. Saves a confirmed, re-validated draft atomically. Safe to retry with the same key.
 * Plan changes (bookings and cancellations) and undos are idempotent per draft.
 */
export async function POST(request: Request) {
  return handle(async () => {
    const { draftId, idempotencyKey } = body.parse(await readJson(request));
    const session = await getCurrentSession();
    const db = getDb();
    const draft = await getDraft(db, session.id, draftId);
    const kind = draft ? draftKind(draft.proposal) : "STOCK";
    if (kind === "UNDO") return commitReversal(db, session.id, draftId);
    if (kind !== "STOCK") return commitPlanDraft(db, session.id, draftId);
    return commitDraft(db, session.id, draftId, idempotencyKey);
  });
}
