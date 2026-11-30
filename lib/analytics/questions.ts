import "server-only";
import { z } from "zod";
import type { DbLike } from "@/lib/db/client";
import { ZERO, money, sum } from "@/lib/decimal";
import { formatDateTime, formatQty, formatRupees, unitLabel } from "@/lib/format";
import { businessDayStart, throughNow } from "@/lib/time";
import { amountsByProductDay, wasteEvents } from "./facts";
import { computeInsights, q } from "./insights";
import { listActivity } from "./views";

export const questionSchema = z.object({
  kind: z.enum(["LOW_STOCK", "CURRENT_STOCK", "USAGE_COST", "WASTE_SUMMARY", "RECENT_ACTIVITY"]),
  productId: z.string().max(100).nullable().optional(),
  period: z.enum(["TODAY", "THIS_WEEK", "LAST_30_DAYS"]).nullable().optional(),
});
export type QuestionInput = z.infer<typeof questionSchema>;

export type Evidence = { label: string; value: string; detail?: string; href?: string; tone?: "amber" | "coral" | "sage" | "plain" };

export type Answer = {
  supported: true;
  kind: QuestionInput["kind"];
  title: string;
  answer: string;
  periodLabel: string | null;
  evidence: Evidence[];
  explanation: string[];
  followUp: { label: string; href: string } | null;
  needsProduct?: boolean;
};

export type UnsupportedAnswer = {
  supported: false;
  title: string;
  answer: string;
  examples: string[];
};

export const SUPPORTED_EXAMPLES = [
  "What should I order?",
  "How much Mocha 5.3 is left?",
  "Which products cost the most this week?",
  "What was wasted recently?",
  "What happened with my stock today?",
];

export function unsupportedAnswer(): UnsupportedAnswer {
  return {
    supported: false,
    title: "We can't answer that yet",
    answer: "BoloStock can answer questions about your stock, what to order, what was used, product costs and waste.",
    examples: SUPPORTED_EXAMPLES,
  };
}

function periodWindow(period: QuestionInput["period"], fallback: NonNullable<QuestionInput["period"]>, now: Date) {
  const p = period ?? fallback;
  if (p === "TODAY") return { period: p, from: businessDayStart(now, 0), label: "today" };
  if (p === "LAST_30_DAYS") return { period: p, from: businessDayStart(now, -29), label: "in the last 30 days" };
  return { period: p, from: businessDayStart(now, -6), label: "this week" };
}

/**
 * Read-only answers computed from this session's ledger with fixed templates.
 * No language model produces any number or sentence here.
 */
export async function answerQuestion(db: DbLike, sessionId: string, input: QuestionInput, now = new Date()): Promise<Answer> {
  const bundle = await computeInsights(db, sessionId, now);
  const { catalog, replenishment, cards } = bundle;

  switch (input.kind) {
    case "LOW_STOCK": {
      // Same order as the Things to do cards: most urgent first.
      const orderCards = cards.filter((c) => c.kind === "ORDER_SOON");
      const low = orderCards.map((c) => replenishment.find((r) => r.code === c.productCode)!);
      if (low.length === 0) {
        return {
          supported: true,
          kind: input.kind,
          title: "Nothing to order right now",
          answer: "Every product is above its order level based on your recorded entries.",
          periodLabel: null,
          evidence: replenishment.slice(0, 4).map((r) => ({
            label: r.shortName,
            value: `${q(r.balance, r.baseUnit)} left`,
            detail: `Reorder at ${q(r.reorderPoint, r.baseUnit)}`,
            href: `/stock/${r.code}`,
            tone: "sage",
          })),
          explanation: ["A product is flagged when its recorded stock falls below its order level."],
          followUp: { label: "See all stock", href: "/stock" },
        };
      }
      const names = low.map((r) => r.shortName);
      const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
      return {
        supported: true,
        kind: input.kind,
        title: "Time to order",
        answer:
          low.length === 1
            ? `${list} is below its order level. You have ${q(low[0].balance, low[0].baseUnit)} left.`
            : `${list} are below their order levels.`,
        periodLabel: null,
        evidence: low.map((r) => ({
          label: r.shortName,
          value: `${q(r.balance, r.baseUnit)} left`,
          detail: r.suggestion
            ? `Order level ${q(r.reorderPoint, r.baseUnit)}. Suggested order: ${r.suggestion.packs} ${unitLabel(r.suggestion.packUnit, r.suggestion.packs)} (${formatQty(r.suggestion.baseQuantity, r.baseUnit)}).`
            : `Below the minimum of ${q(r.minStock, r.baseUnit)}.`,
          href: `/stock/${r.code}#order`,
          tone: "amber",
        })),
        explanation: orderCards.flatMap((c) => c.calculation.slice(0, 3)),
        followUp: { label: "See what you need to order", href: "/todo" },
      };
    }

    case "CURRENT_STOCK": {
      if (!input.productId) {
        return {
          supported: true,
          kind: input.kind,
          title: "Which product?",
          answer: "Choose a product to see how much is left.",
          periodLabel: null,
          evidence: [],
          explanation: [],
          followUp: null,
          needsProduct: true,
        };
      }
      const r = replenishment.find((x) => x.code === input.productId);
      if (!r) {
        return {
          supported: true,
          kind: input.kind,
          title: "Product not found",
          answer: "We couldn't find that product in your stock list.",
          periodLabel: null,
          evidence: [],
          explanation: [],
          followUp: { label: "See all stock", href: "/stock" },
          needsProduct: true,
        };
      }
      return {
        supported: true,
        kind: input.kind,
        title: r.orderSoon ? "Time to order" : "Enough stock",
        answer: `You have ${q(r.balance, r.baseUnit)} of ${r.shortName} left.${r.orderSoon ? " That is below its order level." : ""}`,
        periodLabel: null,
        evidence: [
          { label: "Recorded stock", value: q(r.balance, r.baseUnit), tone: r.orderSoon ? "amber" : "sage" },
          {
            label: r.rule === "USAGE" ? "Order level" : "Minimum stock",
            value: q(r.reorderPoint, r.baseUnit),
            detail: r.avgDaily ? `Based on about ${q(r.avgDaily, r.baseUnit)} used a day` : "Not enough usage history to estimate daily use",
          },
        ],
        explanation: [
          "This amount is based on your recorded entries. A physical count can confirm what is actually there.",
          ...(cards.find((c) => c.productCode === r.code && c.kind === "ORDER_SOON")?.calculation.slice(0, 3) ?? []),
        ],
        followUp: { label: `See ${r.shortName}`, href: `/stock/${r.code}` },
      };
    }

    case "USAGE_COST": {
      const w = periodWindow(input.period, "THIS_WEEK", now);
      const usage = await amountsByProductDay(db, sessionId, "CONSUME", w.from, throughNow(now));
      const totals = catalog
        .map((p) => {
          const rows = usage.filter((u) => u.productId === p.id);
          return { p, qty: sum(rows.map((r) => r.quantity)), cost: money(sum(rows.map((r) => r.cost))) };
        })
        .filter((x) => x.cost.gt(0))
        .sort((a, b) => b.cost.comparedTo(a.cost));
      if (totals.length === 0) {
        return {
          supported: true,
          kind: input.kind,
          title: "We don't have enough information yet.",
          answer: `No product use has been recorded ${w.label}.`,
          periodLabel: w.label,
          evidence: [],
          explanation: [],
          followUp: { label: "Make an entry", href: "/entry" },
        };
      }
      const total = money(sum(totals.map((t) => t.cost)));
      return {
        supported: true,
        kind: input.kind,
        title: "Product cost",
        answer: `${totals[0].p.shortName} cost the most ${w.label}: ${formatRupees(totals[0].cost.toString())} of recorded use.`,
        periodLabel: w.label,
        evidence: totals.slice(0, 5).map((t) => ({
          label: t.p.shortName,
          value: formatRupees(t.cost.toString()),
          detail: `${q(t.qty, t.p.baseUnit)} used`,
          href: `/stock/${t.p.code}`,
          tone: "plain",
        })),
        explanation: [
          `Total recorded product cost ${w.label}: ${formatRupees(total.toString())}.`,
          "Cost = amount used × the unit cost saved with each entry. This is product cost only, not profit.",
        ],
        followUp: null,
      };
    }

    case "WASTE_SUMMARY": {
      const w = periodWindow(input.period, "LAST_30_DAYS", now);
      const events = await wasteEvents(db, sessionId, w.from, throughNow(now));
      if (events.length === 0) {
        return {
          supported: true,
          kind: input.kind,
          title: "No waste recorded",
          answer: `No waste has been recorded ${w.label}.`,
          periodLabel: w.label,
          evidence: [],
          explanation: ["We only show waste that was recorded as an entry."],
          followUp: null,
        };
      }
      const total = money(sum(events.map((e) => e.cost)));
      return {
        supported: true,
        kind: input.kind,
        title: "Waste recorded",
        answer: `${events.length} waste ${events.length === 1 ? "entry" : "entries"} ${w.label}, worth ${formatRupees(total.toString())} of product.`,
        periodLabel: w.label,
        evidence: events.map((e) => {
          const p = catalog.find((x) => x.id === e.productId)!;
          return {
            label: p.shortName,
            value: q(e.quantity, p.baseUnit),
            detail: `${e.reason ?? "No reason given"}. ${formatRupees(money(e.cost).toString())}. ${formatDateTime(e.at)}`,
            href: `/activity/${e.transactionId}`,
            tone: "coral",
          };
        }),
        explanation: ["We only show waste that was recorded as an entry, valued at the cost saved with it."],
        followUp: null,
      };
    }

    case "RECENT_ACTIVITY": {
      const w = periodWindow(input.period, "TODAY", now);
      const items = (await listActivity(db, sessionId, { limit: 50 })).filter((i) => new Date(i.at) >= w.from);
      return {
        supported: true,
        kind: input.kind,
        title: "Recent activity",
        answer: items.length
          ? `${items.length} ${items.length === 1 ? "entry was" : "entries were"} recorded ${w.label}.`
          : `Nothing has been recorded ${w.label} yet.`,
        periodLabel: w.label,
        evidence: items.slice(0, 6).map((i) => ({
          label: i.title,
          value: i.lines.length === 1 ? q(ZERO.plus(i.lines[0].baseQuantity), i.lines[0].baseUnit) : `${i.lines.length} products`,
          detail: formatDateTime(i.at),
          href: `/activity/${i.id}`,
          tone: "plain",
        })),
        explanation: [],
        followUp: { label: "See all activity", href: "/activity" },
      };
    }
  }
}
