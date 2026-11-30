import { listActivity } from "@/lib/analytics/views";
import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

export async function GET(request: Request) {
  return handle(async () => {
    const url = new URL(request.url);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? 30) || 30));
    const beforeRaw = url.searchParams.get("before");
    const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : undefined;
    const session = await getCurrentSession();
    const items = await listActivity(getDb(), session.id, { limit, before });
    return { items, nextBefore: items.length === limit ? items[items.length - 1].at : null };
  });
}
