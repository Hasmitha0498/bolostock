import { z } from "zod";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { chooseBookingTimes } from "@/lib/plan/prepare";

const body = z.object({ times: z.record(z.string().regex(/^\d{1,2}$/), z.string().regex(/^\d{2}:\d{2}$/)) });

/** Times chosen on the review screen for bookings whose time wasn't heard. Returns a new draft to review. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { times } = body.parse(await readJson(request));
    const session = await getCurrentSession();
    return chooseBookingTimes(getDb(), session.id, id, times);
  });
}
