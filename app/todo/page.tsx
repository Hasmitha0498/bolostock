import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";
import { computeInsights } from "@/lib/analytics/insights";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { InsightCardView } from "@/components/insights/insight-card";
import { EmptyState, PageHeader } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Things to do" };

export default async function TodoPage() {
  const session = await getCurrentSession();
  const { cards } = await computeInsights(getDb(), session.id);
  return (
    <div>
      <PageHeader title="Things to do" description="Here's what is worth checking in your salon." />
      {cards.length ? (
        <ul className="grid gap-5 xl:grid-cols-2">
          {cards.map((c) => (
            <li key={c.id} data-testid={`card-${c.id}`}>
              <InsightCardView card={c} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing needs your attention right now.">Every product is above its reorder point and no waste was recorded this week.</EmptyState>
      )}
      <Link href="/ask?q=LOW_STOCK" className="mt-6 flex items-center gap-3 rounded-[1.25rem] border border-sage-strong bg-sage p-5 font-bold text-forest hover:border-forest">
        <MessageCircleQuestion className="size-6" aria-hidden /> Ask: &ldquo;What should I order?&rdquo;
      </Link>
    </div>
  );
}
