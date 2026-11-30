import Link from "next/link";
import { History } from "lucide-react";
import { listStock } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { StockBrowser } from "@/components/inventory/stock-browser";
import { PageHeader } from "@/components/shared/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My stock" };

export default async function StockPage() {
  const session = await getCurrentSession();
  const { items } = await listStock(getDb(), session.id);
  return (
    <div>
      <PageHeader
        title="My stock"
        description="Everything you're keeping track of."
        action={
          <Link href="/activity" className="btn btn-secondary">
            <History className="size-4" aria-hidden /> Activity
          </Link>
        }
      />
      <StockBrowser items={items} />
      <p className="mt-6 text-sm text-muted-strong">
        These amounts are based on your recorded entries. A physical count can confirm what is actually there.
      </p>
    </div>
  );
}
