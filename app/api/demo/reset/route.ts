import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { resetSession } from "@/lib/demo/session";

/** Restores the original sample salon for this visitor only. */
export async function POST() {
  return handle(async () => {
    const session = await getCurrentSession();
    const fresh = await resetSession(getDb(), session.id);
    return { reset: true, seededAt: fresh.seededAt.toISOString() };
  });
}
