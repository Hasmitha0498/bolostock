import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { loadCatalog } from "@/lib/ledger/catalog";
import { getVoiceStatus } from "@/lib/integrations/voice";
import { AskPanel } from "@/components/insights/ask-panel";
import { answerQuestion, questionSchema } from "@/lib/analytics/questions";
import { PageHeader } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask BoloStock" };

export default async function AskPage(props: PageProps<"/ask">) {
  const sp = await props.searchParams;
  const session = await getCurrentSession();
  const products = (await loadCatalog(getDb(), session.id)).filter((p) => p.active).map((p) => ({ code: p.code, name: p.shortName }));
  const voice = await getVoiceStatus();
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  // A question linked from Home or Things to do is answered on the server, straight from the ledger.
  const initial = questionSchema.safeParse({ kind: str(sp.q), productId: str(sp.product), period: str(sp.period) });
  const initialAnswer = initial.success ? await answerQuestion(getDb(), session.id, initial.data) : null;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Ask BoloStock" description="Quick answers from your own stock records. Every number comes from your saved entries." />
      <AskPanel
        products={products}
        initialQuestion={initial.success ? { kind: initial.data.kind, productId: initial.data.productId ?? null, period: initial.data.period ?? null } : null}
        initialAnswer={initialAnswer}
        voiceLive={voice.live.available}
      />
    </div>
  );
}
