import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { cancelDraft } from "@/lib/ledger/prepare";

export async function POST(_req: Request, ctx: RouteContext<"/api/drafts/[id]/cancel">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const session = await getCurrentSession();
    const cancelled = /^[0-9a-f-]{36}$/i.test(id) ? await cancelDraft(getDb(), session.id, id) : false;
    return { cancelled };
  });
}
