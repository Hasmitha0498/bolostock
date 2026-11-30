import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { getVoiceContext } from "@/lib/integrations/voice";

/** Read-only recognition context (product names, aliases, units, people, services). No prices or balances. */
export async function GET() {
  return handle(async () => {
    const session = await getCurrentSession();
    return getVoiceContext(getDb(), session.id);
  });
}
