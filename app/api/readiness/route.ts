import { z } from "zod";
import { computeReadiness } from "@/lib/analytics/readiness";
import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

const query = z.object({ serviceType: z.string().max(80).optional(), extra: z.coerce.number().int().min(0).max(20).optional() });

/** Tomorrow's readiness. With ?extra=1&serviceType=Lightening it answers a what-if without booking anything. */
export async function GET(request: Request) {
  return handle(async () => {
    const url = new URL(request.url);
    const q = query.parse({ serviceType: url.searchParams.get("serviceType") ?? undefined, extra: url.searchParams.get("extra") ?? undefined });
    const session = await getCurrentSession();
    return computeReadiness(getDb(), session.id, new Date(), q.extra && q.serviceType ? { extra: { serviceType: q.serviceType, count: q.extra } } : {});
  });
}
