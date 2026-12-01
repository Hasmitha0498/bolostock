import Link from "next/link";
import { CalendarPlus, CalendarX, ChevronRight, ClipboardList, PackageMinus, PackagePlus, PencilLine, Scissors, Archive, Undo2 } from "lucide-react";
import type { ActivityEntry, ActivityItem, PlanActivityItem } from "@/lib/analytics/views";
import { formatQty, formatTime } from "@/lib/format";

const ICONS = { CONSUME: Scissors, RECEIVE: PackagePlus, WASTE: PackageMinus, CORRECT: PencilLine, OPENING: Archive, REVERSE: Undo2 } as const;
const ICON_TONE: Record<string, string> = {
  CONSUME: "bg-sage text-forest",
  RECEIVE: "bg-sage text-forest",
  WASTE: "bg-coral text-coral-ink",
  CORRECT: "bg-amber text-amber-ink",
  OPENING: "bg-oat text-muted-strong",
  REVERSE: "bg-amber text-amber-ink",
};

export function lineSummary(item: ActivityItem): string {
  return item.lines
    .map((l) => {
      if (item.type === "CORRECT" || item.type === "REVERSE") return `${l.productName}: ${l.direction === 1 ? "+" : "-"}${formatQty(l.baseQuantity, l.baseUnit)}`;
      return `${l.productName}: ${formatQty(l.baseQuantity, l.baseUnit)}`;
    })
    .join(", ");
}

const PLAN_ICONS = { BOOK: CalendarPlus, CANCEL: CalendarX, RECIPE: ClipboardList } as const;

function when(at: string, showDate: boolean) {
  return (
    <time dateTime={at}>{showDate ? new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) + ", " : ""}{formatTime(at)}</time>
  );
}

/** A plan change has no detail page, so its row is not a link. */
function PlanRow({ item, showDate }: { item: PlanActivityItem; showDate: boolean }) {
  const Icon = PLAN_ICONS[item.planKind];
  return (
    <li data-testid="activity-plan">
      <div className="flex items-start gap-3 rounded-2xl p-3">
        <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-oat text-forest">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-charcoal">{item.title}</span>
          {item.transcript && <span className="mt-0.5 block text-[0.95rem] text-charcoal">&ldquo;{item.transcript}&rdquo;</span>}
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-strong">
            {when(item.at, showDate)}
            <span aria-hidden>·</span>
            <span>{item.sourceLabel}</span>
            <span className="chip bg-oat text-muted-strong">Plan change</span>
          </span>
        </span>
      </div>
    </li>
  );
}

export function ActivityRow({ item, showDate = false }: { item: ActivityEntry; showDate?: boolean }) {
  if (item.kind === "PLAN") return <PlanRow item={item} showDate={showDate} />;
  const Icon = ICONS[item.type as keyof typeof ICONS] ?? Archive;
  return (
    <li>
      <Link href={`/activity/${item.id}`} className="group flex items-start gap-3 rounded-2xl p-3 hover:bg-oat">
        <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ${ICON_TONE[item.type] ?? "bg-oat"}`}>
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-charcoal">{item.title}</span>
          <span className="mt-0.5 block text-[0.95rem] text-charcoal">{lineSummary(item)}</span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-strong">
            {when(item.at, showDate)}
            {!item.isSample && (
              <>
                <span aria-hidden>·</span>
                <span>{item.sourceLabel}</span>
              </>
            )}
            {item.correctionCount > 0 && <span className="chip bg-amber text-amber-ink">Corrected</span>}
            {item.reversedById && (
              <span className="chip bg-coral text-coral-ink" data-testid="chip-undone">
                Undone
              </span>
            )}
            {item.editedOnReview && <span className="chip bg-oat text-muted-strong">Edited on review</span>}
          </span>
        </span>
        <ChevronRight className="mt-2 size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
