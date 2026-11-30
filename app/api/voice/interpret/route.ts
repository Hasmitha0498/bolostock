import { z } from "zod";
import { fail, handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import {
  MAX_AUDIO_BYTES,
  handleInterpretation,
  interpretAudioRequest,
  interpretTextRequest,
  simulatorEnabled,
} from "@/lib/integrations/voice";

const textBody = z.object({ transcript: z.string().trim().min(1).max(2000), requestId: z.string().max(200).optional() });
const simulatorBody = z.object({ simulator: z.literal(true), interpretation: z.unknown() });

/**
 * Thin bridge to the voice package. Returns an interpretation plus either a
 * validated draft (never committed), a database answer, or an explanation.
 *
 * - multipart/form-data with `audio` (+ `requestId`): live speech via Satish's package
 * - JSON `{ transcript }`: live text interpretation via Satish's package
 * - JSON `{ simulator: true, interpretation }`: development simulator only
 */
export async function POST(request: Request) {
  return handle(async () => {
    const session = await getCurrentSession();
    const db = getDb();
    const type = request.headers.get("content-type") ?? "";

    if (type.startsWith("multipart/form-data")) {
      const length = Number(request.headers.get("content-length") ?? 0);
      if (length > MAX_AUDIO_BYTES + 64 * 1024) return fail("AUDIO_TOO_LARGE", "That recording is too long. Please keep it short.", 413);
      const form = await request.formData();
      const audio = form.get("audio");
      if (!(audio instanceof Blob)) return fail("NO_AUDIO", "We didn't hear anything. Nothing was saved. Please try again.", 400);
      return interpretAudioRequest(db, session.id, {
        audio: new Uint8Array(await audio.arrayBuffer()),
        mimeType: audio.type || String(form.get("mimeType") ?? "audio/webm"),
        requestId: typeof form.get("requestId") === "string" ? String(form.get("requestId")) : undefined,
      });
    }

    const json = await readJson(request);
    const sim = simulatorBody.safeParse(json);
    if (sim.success) {
      if (!simulatorEnabled()) return fail("SIMULATOR_DISABLED", "The development simulator is turned off here.", 403);
      return handleInterpretation(db, session.id, sim.data.interpretation, "SIMULATOR");
    }
    const { transcript, requestId } = textBody.parse(json);
    return interpretTextRequest(db, session.id, { transcript, requestId });
  });
}
