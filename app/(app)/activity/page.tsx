import Link from "next/link";
import { listActivity } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { relativeDayLabel } from "@/lib/format";
import { ActivityRow } from "@/components/inventory/activity-row";
import { EmptyState, PageHeader } from "@/components/shared/ui";
import type { ActivityEntry } from "@/lib/analytics/views";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity" };

const PAGE = 30;

export default async function ActivityPage(props: PageProps<"/activity">) {
  const sp = await props.searchParams;
  const beforeRaw = typeof sp.before === "string" ? sp.before : null;
  const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : undefined;
  const session = await getCurrentSession();
  const items = await listActivity(getDb(), session.id, { limit: PAGE, before });

  const groups: Array<[string, ActivityEntry[]]> = [];
  for (const item of items) {
    const label = relativeDayLabel(item.at);
    const last = groups[groups.length - 1];
    if (last && last[0] === label) last[1].push(item);
    else groups.push([label, [item]]);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Activity" description="Everything that came in or went out, and every booking and recipe change, newest first. Entries from before today are sample history." />
      {items.length === 0 ? (
        <EmptyState title="No entries yet." action={<Link href="/entry" className="btn btn-primary">Make an entry</Link>}>
          Entries appear here after you confirm them.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map(([label, list]) => (
            <section key={label} aria-label={label}>
              <h2 className="label-caps mb-2 text-muted-strong">{label}</h2>
              <ul className="card divide-y divide-line p-2">
                {list.map((i) => (
                  <ActivityRow key={i.id} item={i} />
                ))}
              </ul>
            </section>
          ))}
          {items.length === PAGE && (
            <Link href={`/activity?before=${encodeURIComponent(items[items.length - 1].at)}`} className="btn btn-secondary w-full">
              Show older entries
            </Link>
          )}
          {before && (
            <Link href="/activity" className="btn btn-quiet w-full">
              Back to newest
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
