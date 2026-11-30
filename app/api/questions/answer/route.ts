import { answerQuestion, questionSchema } from "@/lib/analytics/questions";
import { handle, readJson } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";

/** Read-only answers to supported stock questions, calculated from the ledger. */
export async function POST(request: Request) {
  return handle(async () => {
    const question = questionSchema.parse(await readJson(request));
    const session = await getCurrentSession();
    return answerQuestion(getDb(), session.id, question);
  });
}
