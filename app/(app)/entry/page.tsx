import Link from "next/link";
import { ChevronRight, Keyboard } from "lucide-react";
import { ENTRY_EXAMPLES } from "@/lib/demo/examples";
import { listStock } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { getVoiceStatus } from "@/lib/integrations/voice";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { MicPanel } from "@/components/entry/mic-panel";
import { DevSimulator } from "@/components/entry/dev-simulator";
import { ProductExamples, type EntryProduct } from "@/components/entry/product-examples";
import { PageHeader } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Make an entry" };

const FEATURED = ["p_mocha53", "p_developer20", "p_bleach", "p_toner"];

export default async function EntryPage() {
  const session = await getCurrentSession();
  const [{ items }, voice] = [await listStock(getDb(), session.id), await getVoiceStatus()];
  const all: EntryProduct[] = items.map((i) => ({
    code: i.code,
    shortName: i.shortName,
    name: i.name,
    balance: i.balance,
    baseUnit: i.baseUnit,
    packUnit: i.packUnit,
    packQuantity: i.packQuantity,
    status: i.status,
    statusLabel: i.statusLabel,
  }));
  const live = voice.live.available;
  const featured = FEATURED.map((c) => all.find((p) => p.code === c)).filter((p): p is EntryProduct => Boolean(p));

  const examples = (
    <section aria-labelledby="try-title" className={live ? "card p-5" : "card border-sage-strong p-5 sm:p-6"}>
      <h2 id="try-title" className={live ? "label-caps text-muted-strong" : "text-xl font-extrabold"}>
        {live ? "Try saying" : "Start with an example"}
      </h2>
      {!live && <p className="mt-1 text-muted-strong">Tap one and the entry is filled in for you. You check it before anything is saved.</p>}
      <ul className="mt-3 space-y-2.5">
        {ENTRY_EXAMPLES.map((e, i) => (
          <li key={e.id}>
            {live ? (
              <p className={`rounded-2xl p-4 text-[1.02rem] font-medium ${i === 0 ? "bg-sage" : "border border-line"}`}>
                <span className="block text-sm font-semibold text-forest">{e.situation}</span>
                <span className="mt-0.5 block">&ldquo;{e.sentence}&rdquo;</span>
              </p>
            ) : (
              <Link
                href={`/entry/manual?example=${e.id}`}
                className={`group flex items-center gap-3 rounded-2xl p-4 text-[1.02rem] font-medium hover:border-forest ${i === 0 ? "border border-sage-strong bg-sage" : "border border-line"}`}
                data-testid={`example-${e.id}`}
              >
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-forest">{e.situation}</span>
                  <span className="mt-0.5 block">&ldquo;{e.sentence}&rdquo;</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-forest transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ul>
      {live && <p className="mt-3 text-sm text-muted-strong">Say it your own way. Different words and amounts work too.</p>}
    </section>
  );

  return (
    <div>
      <PageHeader
        title="What happened with your stock?"
        description={live ? "Tell us what you used, received or threw away. Just speak normally." : "Tell us what you used, received or threw away."}
      />
      {live ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6 lg:order-2">
            <MicPanel liveAvailable={live} unavailableMessage={voice.message} />
            <p className="text-center">
              <Link href="/entry/manual" className="btn btn-quiet">
                <Keyboard className="size-4" aria-hidden /> Prefer typing? Type an entry
              </Link>
            </p>
            {voice.simulatorEnabled && <DevSimulator fixtures={VOICE_FIXTURES} />}
          </div>
          <div className="space-y-6 lg:order-1">
            <ProductExamples featured={featured} all={all} />
            {examples}
          </div>
        </div>
      ) : (
        // Voice off: the examples lead, the voice note stays small, stock is shown alongside.
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            {examples}
            <MicPanel liveAvailable={live} unavailableMessage={voice.message} />
          </div>
          <div className="space-y-6">
            <ProductExamples featured={featured} all={all} />
            {voice.simulatorEnabled && <DevSimulator fixtures={VOICE_FIXTURES} />}
          </div>
        </div>
      )}
    </div>
  );
}
