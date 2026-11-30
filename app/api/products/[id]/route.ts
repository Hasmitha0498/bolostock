import { getProductDetail } from "@/lib/analytics/views";
import { fail, handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

export async function GET(_req: Request, ctx: RouteContext<"/api/products/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const session = await getCurrentSession();
    const detail = await getProductDetail(getDb(), session.id, id);
    return detail ?? fail("PRODUCT_NOT_FOUND", "We couldn't find that product.", 404);
  });
}
