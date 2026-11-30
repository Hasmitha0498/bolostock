import { handle } from "@/lib/api/http";
import { getVoiceStatus } from "@/lib/integrations/voice";

/** Voice readiness. Never exposes provider credentials. */
export async function GET() {
  return handle(() => getVoiceStatus());
}
