import Link from "next/link";
import { Keyboard } from "lucide-react";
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
const EXAMPLES = [
  "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218.",
  "We received two tubes of Mocha 5.3.",
  "We threw away 50 ml of toner because it spilled.",
];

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
  const featured = FEATURED.map((c) => all.find((p) => p.code === c)).filter((p): p is EntryProduct => Boolean(p));

  return (
    <div>
      <PageHeader title="What happened with your stock?" description="Tell us what you used, received or threw away. Just speak normally." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6 lg:order-2">
          <MicPanel liveAvailable={voice.live.available} unavailableMessage={voice.message} />
          <p className="text-center">
            <Link href="/entry/manual" className="btn btn-quiet">
              <Keyboard className="size-4" aria-hidden /> Prefer typing? Type an entry
            </Link>
          </p>
          {voice.simulatorEnabled && <DevSimulator fixtures={VOICE_FIXTURES} />}
        </div>
        <div className="space-y-6 lg:order-1">
          <ProductExamples featured={featured} all={all} />
          <section aria-labelledby="try-title" className="card p-5">
            <h2 id="try-title" className="label-caps text-muted-strong">
              Try saying
            </h2>
            <ul className="mt-3 space-y-2.5">
              {EXAMPLES.map((e, i) => (
                <li key={e} className={`rounded-2xl p-4 text-[1.02rem] font-medium ${i === 0 ? "bg-sage" : "border border-line"}`}>
                  &ldquo;{e}&rdquo;
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted-strong">These are examples. Say it your own way: different words and amounts work too.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
