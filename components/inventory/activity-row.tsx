import Link from "next/link";
import { ChevronRight, PackageMinus, PackagePlus, PencilLine, Scissors, Archive, Undo2 } from "lucide-react";
import type { ActivityItem } from "@/lib/analytics/views";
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

export function ActivityRow({ item, showDate = false }: { item: ActivityItem; showDate?: boolean }) {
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
            <time dateTime={item.at}>{showDate ? new Date(item.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) + ", " : ""}{formatTime(item.at)}</time>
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
