import { appointmentChangeSchema, changeAppointments } from "@/lib/analytics/plan";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

/** Book or cancel one of tomorrow's sample appointments for a service type. */
export async function POST(request: Request) {
  return handle(async () => {
    const input = appointmentChangeSchema.parse(await readJson(request));
    const session = await getCurrentSession();
    return changeAppointments(getDb(), session.id, input);
  });
}
