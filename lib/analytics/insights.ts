import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DbLike } from "@/lib/db/client";
import { Decimal, ZERO, dec, money, sum } from "@/lib/decimal";
import { formatDateTime, formatNumber, formatRupees, formatTime, relativeDayLabel, unitLabel } from "@/lib/format";
import { getBalances, loadCatalog, notReversed, type CatalogProduct } from "@/lib/ledger/catalog";
import { businessDayStart, throughNow } from "@/lib/time";
import { amountsByProductDay, firstMovementByProduct, wasteEvents } from "./facts";
import { MIN_USAGE_DAYS, USAGE_WINDOW_DAYS, computeReplenishment, orderNote, type ReplenishmentInfo } from "./replenishment";
import { computeReadiness, type Readiness } from "./readiness";

export const EXCESS_LOOKBACK_DAYS = 30;
export const EXCESS_MULTIPLIER = 4;
export const WASTE_CARD_DAYS = 7;
/** Started services from today and yesterday are checked for missing usage entries. */
export const MISSING_ENTRY_DAYS = 2;

export type InsightKind = "READINESS" | "ORDER_SOON" | "MISSING_ENTRY" | "WASTE" | "EXCESS" | "MISMATCH";

export type InsightCard = {
  id: string;
  kind: InsightKind;
  label: string;
  productCode: string;
  productName: string;
  headline: string;
  /** What happened. */
  what: string;
  /** Why it matters. */
  why: string;
  /** What the owner can do. */
  todo: string;
  figures: Array<{ label: string; value: string }>;
  calculation: string[];
  action: { label: string; href: string };
  links: Array<{ label: string; href: string }>;
  /** Recorded rupee value behind this card (waste cost, value on the shelf). Never an estimate. */
  amount: string | null;
};

export const q = (value: Decimal, unit: string, dp = 1) => {
  const v = value.toDecimalPlaces(dp).toString();
  return `${formatNumber(v)} ${unitLabel(unit, v)}`;
};

function orderSoonCard(r: ReplenishmentInfo): InsightCard {
  const left = q(r.balance, r.baseUnit);
  const figures = [{ label: "Left", value: left }];
  const calculation: string[] = [];
  let what: string;
  let why: string;
  let todo: string;

  if (r.rule === "USAGE" && r.avgDaily && r.leadDays !== null) {
    const avg = q(r.avgDaily, r.baseUnit);
    figures.push(
      { label: "Average use", value: `${avg} a day` },
      { label: "Supplier takes", value: `${r.leadDays} days` },
      { label: "Order level", value: q(r.reorderPoint, r.baseUnit) },
    );
    what = `You've been using about ${avg} a day over the last ${USAGE_WINDOW_DAYS} days.`;
    const cover = r.daysOfCover ? r.daysOfCover.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber() : null;
    why =
      cover !== null && cover < r.leadDays
        ? `At that pace ${left} lasts about ${cover} ${cover === 1 ? "day" : "days"}, and your supplier takes ${r.leadDays} days.`
        : `Your supplier takes ${r.leadDays} days, so stock should be ordered before it drops below ${q(r.reorderPoint, r.baseUnit)}.`;
    todo = r.suggestion
      ? `Review your next order. A suggested amount is ${r.suggestion.packs} ${unitLabel(r.suggestion.packUnit, r.suggestion.packs)} (${q(dec(r.suggestion.baseQuantity), r.baseUnit, 0)}). ${orderNote(r.suggestion)}`
      : "Review your next order.";
    calculation.push(
      `Average use: ${q(r.usage7, r.baseUnit)} used in the last ${USAGE_WINDOW_DAYS} full days ÷ ${USAGE_WINDOW_DAYS} = ${avg} a day.`,
      `Order level: ${avg} a day × ${r.leadDays} days delivery + ${q(r.safetyStock, r.baseUnit)} buffer = ${q(r.reorderPoint, r.baseUnit)}.`,
      `${left} is below ${q(r.reorderPoint, r.baseUnit)}, so it is time to order.`,
    );
    if (r.suggestion) calculation.push(`Suggested amount: ${r.suggestion.calculation}`);
    calculation.push("This is an estimate for you to review. BoloStock does not place orders.");
  } else {
    figures.push({ label: "Minimum", value: q(r.minStock, r.baseUnit) });
    what = `We don't have enough usage history yet to estimate daily use (recorded on ${r.usageDays} of the last ${USAGE_WINDOW_DAYS} days).`;
    why = `Stock is below the minimum of ${q(r.minStock, r.baseUnit)} set for this product.`;
    todo = "Check the shelf and decide whether to order.";
    calculation.push(
      `Daily use is only estimated when use is recorded on at least ${MIN_USAGE_DAYS} of the last ${USAGE_WINDOW_DAYS} days.`,
      `Until then we compare stock with the minimum: ${left} is below ${q(r.minStock, r.baseUnit)}.`,
    );
  }

  return {
    id: `order-${r.code}`,
    kind: "ORDER_SOON",
    label: "Time to order",
    productCode: r.code,
    productName: r.shortName,
    headline: `${left} left`,
    what,
    why,
    todo,
    figures,
    calculation,
    action: { label: "See how much to order", href: `/stock/${r.code}#order` },
    links: [{ label: "See recorded use", href: `/stock/${r.code}` }],
    amount: null,
  };
}

async function wasteCards(db: DbLike, sessionId: string, catalog: CatalogProduct[], now: Date): Promise<InsightCard[]> {
  const events = await wasteEvents(db, sessionId, businessDayStart(now, -(WASTE_CARD_DAYS - 1)), throughNow(now));
  const byProduct = new Map<string, typeof events>();
  for (const e of events) byProduct.set(e.productId, [...(byProduct.get(e.productId) ?? []), e]);
  return [...byProduct.entries()].map(([productId, list]) => {
    const p = catalog.find((x) => x.id === productId)!;
    const total = sum(list.map((e) => e.quantity));
    const cost = money(sum(list.map((e) => e.cost)));
    const reasons = [...new Set(list.map((e) => e.reason ?? "No reason given"))];
    const latest = list[0];
    return {
      id: `waste-${p.code}`,
      kind: "WASTE" as const,
      label: "Waste recorded",
      productCode: p.code,
      productName: p.shortName,
      headline: q(total, p.baseUnit),
      what:
        list.length === 1
          ? `${q(total, p.baseUnit)} of ${p.shortName} was recorded as wasted. Reason: ${reasons[0]}.`
          : `${list.length} waste entries for ${p.shortName} in the last ${WASTE_CARD_DAYS} days, ${q(total, p.baseUnit)} in total.`,
      why: `That is ${formatRupees(cost.toString())} of product at the recorded cost.`,
      todo: "Check what happened and whether it can be avoided next time.",
      figures: [
        { label: "Amount", value: q(total, p.baseUnit) },
        { label: "Cost", value: formatRupees(cost.toString()) },
        { label: reasons.length > 1 ? "Reasons" : "Reason", value: reasons.join(", ") },
        { label: "Recorded", value: formatDateTime(latest.at) },
      ],
      calculation: list.map(
        (e) => `${formatDateTime(e.at)}: ${q(e.quantity, p.baseUnit)} × ${formatRupees(e.quantity.isZero() ? "0" : e.cost.div(e.quantity).toString())} per ${unitLabel(p.baseUnit, 1)} = ${formatRupees(money(e.cost).toString())}`,
      ),
      action: { label: "See waste details", href: `/activity/${latest.transactionId}` },
      links: list.slice(1).map((e) => ({ label: `Waste on ${formatDateTime(e.at)}`, href: `/activity/${e.transactionId}` })),
      amount: cost.toString(),
    };
  });
}

async function excessCards(
  db: DbLike,
  sessionId: string,
  catalog: CatalogProduct[],
  replenishment: ReplenishmentInfo[],
  now: Date,
): Promise<InsightCard[]> {
  const from = businessDayStart(now, -EXCESS_LOOKBACK_DAYS);
  const usage = await amountsByProductDay(db, sessionId, "CONSUME", from, throughNow(now));
  const firstMoves = await firstMovementByProduct(db, sessionId);
  const cards: InsightCard[] = [];
  for (const r of replenishment) {
    const p = catalog.find((x) => x.id === r.productId)!;
    const first = firstMoves.get(p.id);
    // Only judge when the history covers the whole lookback period.
    if (!first || first.getTime() > from.getTime() + 86_400_000 || r.orderSoon || r.balance.lte(0)) continue;
    const used = sum(usage.filter((u) => u.productId === p.id).map((u) => u.quantity));
    if (used.gt(0) && r.balance.lt(used.times(EXCESS_MULTIPLIER))) continue;
    const lastsDays = used.gt(0) ? r.balance.div(used.div(EXCESS_LOOKBACK_DAYS)).toDecimalPlaces(0).toNumber() : null;
    const value = p.unitCost ? money(r.balance.times(p.unitCost)) : null;
    cards.push({
      id: `excess-${p.code}`,
      kind: "EXCESS",
      label: "You may have too much",
      productCode: p.code,
      productName: p.shortName,
      headline: `${q(r.balance, p.baseUnit)} available`,
      what: used.gt(0)
        ? `Only ${q(used, p.baseUnit)} used in the past ${EXCESS_LOOKBACK_DAYS} days.`
        : `No use recorded in the past ${EXCESS_LOOKBACK_DAYS} days.`,
      why:
        lastsDays !== null
          ? `At the recorded pace this would last about ${lastsDays} days${value ? `, with ${formatRupees(value.toString())} of product recorded in stock` : ""}.`
          : `${value ? `${formatRupees(value.toString())} of product is recorded in stock. ` : ""}Recorded use may be missing, or the product may be slow to sell.`,
      todo: "Check upcoming services and expiry dates before ordering more.",
      figures: [
        { label: "Available", value: q(r.balance, p.baseUnit) },
        { label: `Used in ${EXCESS_LOOKBACK_DAYS} days`, value: q(used, p.baseUnit) },
        ...(value ? [{ label: "Value on shelf", value: formatRupees(value.toString()) }] : []),
      ],
      calculation: [
        `Recorded use in the past ${EXCESS_LOOKBACK_DAYS} days: ${q(used, p.baseUnit)}.`,
        `We suggest a check when stock is ${EXCESS_MULTIPLIER} times or more of that use. ${q(r.balance, p.baseUnit)} is ${used.gt(0) ? `${r.balance.div(used).toDecimalPlaces(1)} times` : "more than"} the recorded use.`,
        "This is a review suggestion based on recorded use only. It does not mean too much was ordered.",
      ],
      action: { label: "See product details", href: `/stock/${p.code}` },
      links: [],
      amount: value?.toString() ?? null,
    });
  }
  return cards;
}

/**
 * Services that have started but have no products recorded. Missed entries are the main
 * reason shared-stock records drift, so this nudges the team to record while it is fresh.
 */
async function missingEntryCards(db: DbLike, sessionId: string, now: Date): Promise<InsightCard[]> {
  const result = await db.execute(sql`
    SELECT s.reference, s.service_type, s.scheduled_at, e.name AS employee_name
    FROM services s
    LEFT JOIN employees e ON e.id = s.employee_id
    WHERE s.session_id = ${sessionId}
      AND s.status = 'BOOKED'
      AND s.scheduled_at >= ${businessDayStart(now, -(MISSING_ENTRY_DAYS - 1)).toISOString()}
      AND s.scheduled_at <= ${now.toISOString()}
      AND NOT EXISTS (
        SELECT 1 FROM inventory_transactions t
        WHERE t.session_id = ${sessionId} AND t.service_id = s.id AND t.type = 'CONSUME' AND ${notReversed(sql`t.id`)}
      )
    ORDER BY s.scheduled_at
  `);
  return (result.rows as Array<Record<string, string | null>>).map((r) => {
    const at = new Date(r.scheduled_at as string);
    const when = `${relativeDayLabel(at.toISOString(), now).toLowerCase()} at ${formatTime(at)}`;
    const who = r.employee_name ?? "the team";
    return {
      id: `missing-${r.reference}`,
      kind: "MISSING_ENTRY" as const,
      label: "Nothing recorded yet",
      productCode: "",
      productName: `Service ${r.reference}`,
      headline: `${who}, ${(r.service_type ?? "service").toLowerCase()}`,
      what: `Service ${r.reference} with ${who} started ${when}, but no products have been recorded for it.`,
      why: "Use that isn't recorded makes stock and product costs look better than they really are.",
      todo: "Record what was used while it's fresh. If no products were needed, you can ignore this.",
      figures: [
        { label: "Service", value: String(r.reference) },
        { label: "Person", value: who },
        { label: "Started", value: formatDateTime(at) },
        { label: "Products recorded", value: "None" },
      ],
      calculation: [
        `Service ${r.reference} was booked for ${formatDateTime(at)}.`,
        "No usage entry is linked to it yet.",
        `We check services from today and yesterday that have already started.`,
      ],
      action: { label: "Record what was used", href: `/entry/manual?service=${encodeURIComponent(String(r.reference))}` },
      links: [],
      amount: null,
    };
  });
}

async function mismatchCards(db: DbLike, sessionId: string, catalog: CatalogProduct[], balances: Map<string, Decimal>): Promise<InsightCard[]> {
  const counts = await db
    .select()
    .from(s.physicalCounts)
    .where(and(eq(s.physicalCounts.sessionId, sessionId)))
    .orderBy(desc(s.physicalCounts.countedAt));
  const seen = new Set<string>();
  const cards: InsightCard[] = [];
  for (const c of counts) {
    if (seen.has(c.productId)) continue;
    seen.add(c.productId);
    if (c.adjustmentTransactionId) continue;
    const p = catalog.find((x) => x.id === c.productId);
    const expected = balances.get(c.productId) ?? ZERO;
    const counted = dec(c.countedQuantity);
    if (!p || expected.eq(counted)) continue;
    cards.push({
      id: `mismatch-${p.code}`,
      kind: "MISMATCH",
      label: "Stock doesn't match",
      productCode: p.code,
      productName: p.shortName,
      headline: `${q(counted, p.baseUnit)} counted`,
      what: `A count found ${q(counted, p.baseUnit)}, but the records say ${q(expected, p.baseUnit)}.`,
      why: "Some entries may be missing or wrong.",
      todo: "Check recent entries for this product.",
      figures: [
        { label: "Counted", value: q(counted, p.baseUnit) },
        { label: "Expected", value: q(expected, p.baseUnit) },
      ],
      calculation: [`Difference: ${q(counted.minus(expected), p.baseUnit)}.`],
      action: { label: "See product details", href: `/stock/${p.code}` },
      links: [],
      amount: null,
    });
  }
  return cards;
}

/** Rupees that need a look, from recorded values only: logged waste plus slow stock on the shelf. */
export function moneyToLookAt(cards: InsightCard[]) {
  const wasted = money(sum(cards.filter((c) => c.kind === "WASTE" && c.amount).map((c) => dec(c.amount!))));
  const idle = money(sum(cards.filter((c) => c.kind === "EXCESS" && c.amount).map((c) => dec(c.amount!))));
  return { wasted, idle, total: wasted.plus(idle) };
}

/** The first-priority card: tomorrow's booked services and the materials they are expected to need. */
function readinessCard(r: Readiness): InsightCard | null {
  if (r.status !== "AT_RISK" && r.status !== "NEEDS_CHECKING") return null;
  const short = r.lines.filter((l) => Number(l.shortage) > 0);
  const first = short[0];
  const appointments = r.services.reduce((n, x) => n + x.appointments, 0);
  if (r.status === "AT_RISK" && first) {
    return {
      id: `readiness-${first.productCode}`,
      kind: "READINESS",
      label: "Tomorrow's services may be affected",
      productCode: first.productCode,
      productName: `Check ${first.productName.toLowerCase()} for tomorrow`,
      headline: `About ${q(dec(first.shortage), first.baseUnit)} short`,
      what: r.summary,
      why: "If it runs out mid-service, a booked customer may have to wait or be rescheduled.",
      todo: r.actions.join(" "),
      figures: [
        { label: "Appointments", value: String(appointments) },
        { label: "Needed", value: q(dec(first.required), first.baseUnit) },
        { label: "Recorded", value: q(dec(first.available), first.baseUnit) },
        { label: "Short", value: q(dec(first.shortage), first.baseUnit) },
      ],
      calculation: r.calculation,
      action: { label: "See tomorrow's plan", href: "/plan" },
      links: [{ label: `See ${first.productName}`, href: `/stock/${first.productCode}` }],
      amount: null,
    };
  }
  return {
    id: "readiness-check",
    kind: "READINESS",
    label: "Tomorrow's plan",
    productCode: "",
    productName: "Check tomorrow's plan details",
    headline: `${appointments} ${appointments === 1 ? "appointment" : "appointments"} booked`,
    what: r.summary,
    why: "Without these details we can't tell whether tomorrow's stock is enough.",
    todo: r.actions.join(" "),
    figures: [{ label: "Appointments", value: String(appointments) }],
    calculation: r.calculation,
    action: { label: "See tomorrow's plan", href: "/plan" },
    links: [],
    amount: null,
  };
}

export type InsightsBundle = {
  cards: InsightCard[];
  replenishment: ReplenishmentInfo[];
  readiness: Readiness;
  catalog: CatalogProduct[];
  balances: Map<string, Decimal>;
};

/** Every actionable card for Things to do, most urgent first. Counts on Home use this same list. */
export async function computeInsights(db: DbLike, sessionId: string, now = new Date()): Promise<InsightsBundle> {
  const catalog = await loadCatalog(db, sessionId);
  const balances = await getBalances(db, sessionId);
  const replenishment = await computeReplenishment(db, sessionId, now, { catalog, balances });

  const order = replenishment
    .filter((r) => r.orderSoon)
    .sort((a, b) => {
      if (a.rule !== b.rule) return a.rule === "USAGE" ? -1 : 1;
      const ac = a.daysOfCover ?? new Decimal(Infinity);
      const bc = b.daysOfCover ?? new Decimal(Infinity);
      return ac.comparedTo(bc);
    })
    .map(orderSoonCard);
  const readiness = await computeReadiness(db, sessionId, now);
  const ready = readinessCard(readiness);
  const missing = await missingEntryCards(db, sessionId, now);
  const waste = await wasteCards(db, sessionId, catalog, now);
  const mismatch = await mismatchCards(db, sessionId, catalog, balances);
  const excess = await excessCards(db, sessionId, catalog, replenishment, now);
  return { cards: [...(ready ? [ready] : []), ...order, ...missing, ...waste, ...mismatch, ...excess], replenishment, catalog, balances, readiness };
}
