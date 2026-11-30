import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { prepareDraft } from "@/lib/ledger/prepare";

/** Step 1 of 2. Validates a proposed entry and returns a preview. Stock does not change. */
export async function POST(request: Request) {
  return handle(async () => {
    const input = await readJson(request);
    const session = await getCurrentSession();
    return prepareDraft(getDb(), session.id, input);
  });
}
