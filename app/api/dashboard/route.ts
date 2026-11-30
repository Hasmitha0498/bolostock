import { getDashboard } from "@/lib/analytics/views";
import { handle } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

export async function GET() {
  return handle(async () => {
    const session = await getCurrentSession();
    return getDashboard(getDb(), session.id);
  });
}
