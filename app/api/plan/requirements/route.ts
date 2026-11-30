import { requirementChangeSchema, setRequirement } from "@/lib/analytics/plan";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

/** Change how much of a product one appointment of a service type is expected to use. */
export async function POST(request: Request) {
  return handle(async () => {
    const input = requirementChangeSchema.parse(await readJson(request));
    const session = await getCurrentSession();
    return setRequirement(getDb(), session.id, input);
  });
}
