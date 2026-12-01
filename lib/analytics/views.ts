import "server-only";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DbLike } from "@/lib/db/client";
import { BUSINESS } from "@/lib/demo/fixture";
import { Decimal, ZERO, dec, money, sum } from "@/lib/decimal";
import { formatBookingDay, formatClock, formatNumber, formatQty, unitLabel } from "@/lib/format";
import { getServiceCost, notReversed } from "@/lib/ledger/catalog";
import { businessDateKey, businessDayStart, throughNow } from "@/lib/time";
import { amountsByProductDay, wasteEvents } from "./facts";
import { computeInsights, EXCESS_LOOKBACK_DAYS, moneyToLookAt, type InsightCard } from "./insights";
import { USAGE_WINDOW_DAYS, type ReplenishmentInfo } from "./replenishment";

/* ------------------------------------------------------------------ activity */

export type ActivityLine = {
  lineId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  enteredQuantity: string;
  enteredUnit: string;
  baseQuantity: string;
  direction: 1 | -1;
  unitCost: string | null;
  lineCost: string | null;
  wasteReason: string | null;
  correctsLineId: string | null;
};

/** A stock entry (including an undo). */
export type ActivityItem = {
  kind: "STOCK";
  id: string;
  type: s.TransactionType;
  title: string;
  verb: string;
  at: string;
  actorName: string | null;
  serviceReference: string | null;
  source: s.TransactionSource;
  sourceLabel: string;
  isSample: boolean;
  editedOnReview: boolean;
  transcript: string | null;
  note: string | null;
  correctsTransactionId: string | null;
  /** Counts corrections that are still in force (not undone). */
  correctionCount: number;
  /** On an undo (REVERSE) entry: the entry it undid. */
  reversesTransactionId: string | null;
  /** On an undone entry: the undo entry. */
  reversedById: string | null;
  lines: ActivityLine[];
};

/** A booking, cancellation or recipe change. It has no detail page. */
export type PlanActivityItem = {
  kind: "PLAN";
  id: string;
  planKind: "BOOK" | "CANCEL" | "RECIPE";
  /** One line, e.g. "Booked Colour service at 2:00 PM tomorrow (service 219)". */
  title: string;
  at: string;
  serviceReference: string | null;
  source: "VOICE" | "SCREEN";
  sourceLabel: string;
  transcript: string | null;
};

/** One row of "what changed": a stock entry or a plan change. */
export type ActivityEntry = ActivityItem | PlanActivityItem;

const PLAN_SOURCE_LABELS: Record<PlanActivityItem["source"], string> = { VOICE: "Voice", SCREEN: "Plan screen" };

const SOURCE_LABELS: Record<s.TransactionSource, string> = {
  SAMPLE: "Sample history",
  VOICE: "Voice",
  SIMULATOR: "Development simulator",
  MANUAL: "Typed in",
};

const VERBS: Record<string, string> = {
  CONSUME: "Used",
  RECEIVE: "Received",
  WASTE: "Wasted",
  CORRECT: "Corrected",
  OPENING: "Opening stock",
  REVERSE: "Undone",
};

function titleFor(type: string, actor: string | null, service: string | null, firstProduct: string | null): string {
  switch (type) {
    case "CONSUME":
      if (actor && service) return `${actor} used products for service ${service}`;
      if (actor) return `${actor} used products`;
      if (service) return `Products used for service ${service}`;
      return "Products used";
    case "RECEIVE":
      return "New stock received";
    case "WASTE":
      return `${firstProduct ?? "Product"} recorded as wasted`;
    case "CORRECT":
      return `${firstProduct ?? "Product"} quantity corrected`;
    case "OPENING":
      return "Opening stock recorded";
    default:
      return "Stock entry";
  }
}

/** Stock entries only (undo entries included), newest first. */
export async function listStockActivity(
  db: DbLike,
  sessionId: string,
  opts: { limit?: number; before?: Date; ids?: string[]; productId?: string } = {},
): Promise<ActivityItem[]> {
  const limit = Math.min(opts.limit ?? 30, 100);
  const conditions = [eq(s.inventoryTransactions.sessionId, sessionId)];
  if (opts.before) conditions.push(lt(s.inventoryTransactions.confirmedAt, opts.before));
  if (opts.ids) conditions.push(inArray(s.inventoryTransactions.id, opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]));
  if (opts.productId) {
    conditions.push(
      sql`${s.inventoryTransactions.id} IN (SELECT transaction_id FROM inventory_lines WHERE session_id = ${sessionId} AND product_id = ${opts.productId})`,
    );
  }
  const rows = await db
    .select({
      t: s.inventoryTransactions,
      actorName: s.employees.name,
      serviceReference: s.services.reference,
    })
    .from(s.inventoryTransactions)
    .leftJoin(s.employees, eq(s.employees.id, s.inventoryTransactions.actorId))
    .leftJoin(s.services, eq(s.services.id, s.inventoryTransactions.serviceId))
    .where(and(...conditions))
    .orderBy(desc(s.inventoryTransactions.confirmedAt), desc(s.inventoryTransactions.createdAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.t.id);
  const lines = await db
    .select({ l: s.inventoryLines, code: s.products.code, name: s.products.shortName, baseUnit: s.products.baseUnit })
    .from(s.inventoryLines)
    .innerJoin(s.products, eq(s.products.id, s.inventoryLines.productId))
    .where(inArray(s.inventoryLines.transactionId, ids))
    .orderBy(s.products.sortOrder);
  const corrections = await db
    .select({ target: s.inventoryTransactions.correctsTransactionId, n: sql<number>`count(*)::int` })
    .from(s.inventoryTransactions)
    .where(
      and(
        eq(s.inventoryTransactions.sessionId, sessionId),
        inArray(s.inventoryTransactions.correctsTransactionId, ids),
        notReversed(sql`${s.inventoryTransactions.id}`),
      ),
    )
    .groupBy(s.inventoryTransactions.correctsTransactionId);
  const reversals = await db
    .select({ id: s.inventoryTransactions.id, target: s.inventoryTransactions.reversesTransactionId })
    .from(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.sessionId, sessionId), inArray(s.inventoryTransactions.reversesTransactionId, ids)));
  // An undo is titled after the entry it undid, which may be on another page.
  const undoneIds = rows.map((r) => r.t.reversesTransactionId).filter((id): id is string => id !== null);
  const undone = undoneIds.length ? await listStockActivity(db, sessionId, { ids: undoneIds, limit: 100 }) : [];

  return rows.map(({ t, actorName, serviceReference }) => {
    const own = lines.filter((x) => x.l.transactionId === t.id);
    const original = t.reversesTransactionId ? undone.find((u) => u.id === t.reversesTransactionId) : undefined;
    return {
      kind: "STOCK" as const,
      id: t.id,
      type: t.type,
      title: t.type === "REVERSE" ? `Undo of ${original?.title ?? "an entry"}` : titleFor(t.type, actorName ?? null, serviceReference ?? null, own[0]?.name ?? null),
      verb: VERBS[t.type] ?? t.type,
      at: t.confirmedAt.toISOString(),
      actorName: actorName ?? null,
      serviceReference: serviceReference ?? null,
      source: t.source,
      sourceLabel: SOURCE_LABELS[t.source],
      isSample: t.source === "SAMPLE",
      editedOnReview: t.editedOnReview,
      transcript: t.transcript,
      note: t.note,
      correctsTransactionId: t.correctsTransactionId,
      correctionCount: corrections.find((c) => c.target === t.id)?.n ?? 0,
      reversesTransactionId: t.reversesTransactionId,
      reversedById: reversals.find((r) => r.target === t.id)?.id ?? null,
      lines: own.map(({ l, code, name, baseUnit }) => ({
        lineId: l.id,
        productCode: code,
        productName: name,
        baseUnit,
        enteredQuantity: dec(l.enteredQuantity).toString(),
        enteredUnit: l.enteredUnit,
        baseQuantity: dec(l.baseQuantity).toString(),
        direction: l.direction as 1 | -1,
        unitCost: l.unitCostSnapshot === null ? null : dec(l.unitCostSnapshot).toString(),
        lineCost: l.unitCostSnapshot ? money(dec(l.baseQuantity).times(l.unitCostSnapshot)).toString() : null,
        wasteReason: l.wasteReason,
        correctsLineId: l.correctsLineId,
      })),
    };
  });
}

type BookingAudit = { reference?: string; serviceType?: string | null; scheduledAt?: string | null };
type RecipeAuditJson = { serviceType?: string; products?: Array<{ productCode?: string; productName?: string; baseUnit?: string; quantity?: string | null }> };

/** "today", "tomorrow" or "Wed 2 Dec", in salon time. */
function bookingDayWord(at: Date, now: Date): string {
  const key = businessDateKey(at);
  if (key === businessDateKey(now)) return "today";
  if (key === businessDateKey(businessDayStart(now, 1))) return "tomorrow";
  return formatBookingDay(at);
}

function planTitle(kind: PlanActivityItem["planKind"], serviceType: string | null, before: unknown, after: unknown, now: Date): string {
  if (kind === "RECIPE") {
    const a = (after ?? {}) as RecipeAuditJson;
    const b = (before ?? {}) as RecipeAuditJson;
    const parts = (a.products ?? []).map((p) => {
      const was = b.products?.find((x) => x.productCode === p.productCode)?.quantity;
      const amount = (v: string | null | undefined) => (v == null ? "no estimate" : formatQty(v, p.baseUnit ?? ""));
      return `${p.productName ?? "Product"} ${amount(p.quantity)}${was != null ? ` (was ${amount(was)})` : " (new)"}`;
    });
    return `${a.serviceType ?? serviceType ?? "Service"} recipe: ${parts.join(", ") || "updated"}`;
  }
  const booking = ((kind === "BOOK" ? after : before) ?? after ?? {}) as BookingAudit;
  const type = booking.serviceType ?? serviceType ?? "Service";
  const when = booking.scheduledAt ? ` at ${formatClock(booking.scheduledAt)} ${bookingDayWord(new Date(booking.scheduledAt), now)}` : "";
  const ref = booking.reference ? ` (service ${booking.reference})` : "";
  return `${kind === "BOOK" ? "Booked" : "Cancelled"} ${type}${when}${ref}`;
}

/** Bookings, cancellations and recipe changes, newest first. */
export async function listPlanActivity(
  db: DbLike,
  sessionId: string,
  opts: { limit?: number; before?: Date; now?: Date } = {},
): Promise<PlanActivityItem[]> {
  const limit = Math.min(opts.limit ?? 30, 100);
  const now = opts.now ?? new Date();
  const conditions = [eq(s.planChanges.sessionId, sessionId)];
  if (opts.before) conditions.push(lt(s.planChanges.createdAt, opts.before));
  const rows = await db
    .select({ p: s.planChanges, serviceReference: s.services.reference })
    .from(s.planChanges)
    .leftJoin(s.services, eq(s.services.id, s.planChanges.serviceId))
    .where(and(...conditions))
    .orderBy(desc(s.planChanges.createdAt), desc(s.planChanges.id))
    .limit(limit);
  return rows.map(({ p, serviceReference }) => {
    const source = p.source === "VOICE" ? "VOICE" : "SCREEN";
    return {
      kind: "PLAN" as const,
      id: p.id,
      planKind: p.kind,
      title: planTitle(p.kind, p.serviceType, p.before, p.after, now),
      at: p.createdAt.toISOString(),
      serviceReference: serviceReference ?? null,
      source,
      sourceLabel: PLAN_SOURCE_LABELS[source],
      transcript: p.transcript,
    };
  });
}

/**
 * Everything that changed: stock entries (undo entries included) and plan changes, merged newest first.
 * Pages by `before` like the stock list. Callers that only make sense for stock use `listStockActivity`.
 */
export async function listActivity(
  db: DbLike,
  sessionId: string,
  opts: { limit?: number; before?: Date; now?: Date } = {},
): Promise<ActivityEntry[]> {
  const limit = Math.min(opts.limit ?? 30, 100);
  const [stock, plan] = await Promise.all([listStockActivity(db, sessionId, { limit, before: opts.before }), listPlanActivity(db, sessionId, { limit, before: opts.before, now: opts.now })]);
  return [...stock, ...plan].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export type TransactionDetail = {
  item: ActivityItem;
  original: ActivityItem | null;
  /** On an undo entry: the entry it undid. On an undone entry: its undo. */
  undoLink: ActivityItem | null;
  /** Corrections still in force (undone corrections are left out). */
  corrections: ActivityItem[];
  /** Per original line: the corrected history. */
  effectiveLines: Array<
    ActivityLine & {
      currentQuantity: string;
      currentCost: string | null;
      history: Array<{ correctionId: string; at: string; previous: string; next: string; difference: string }>;
      canCorrect: boolean;
    }
  >;
  totalCost: string | null;
  serviceCost: string | null;
};

export async function getTransactionDetail(db: DbLike, sessionId: string, id: string): Promise<TransactionDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [item] = await listStockActivity(db, sessionId, { ids: [id], limit: 1 });
  if (!item) return null;
  const original = item.correctsTransactionId ? (await listStockActivity(db, sessionId, { ids: [item.correctsTransactionId], limit: 1 }))[0] ?? null : null;

  const correctionIds = (
    await db
      .select({ id: s.inventoryTransactions.id })
      .from(s.inventoryTransactions)
      .where(
        and(
          eq(s.inventoryTransactions.sessionId, sessionId),
          eq(s.inventoryTransactions.correctsTransactionId, item.id),
          notReversed(sql`${s.inventoryTransactions.id}`),
        ),
      )
  ).map((r) => r.id);
  const corrections = correctionIds.length ? (await listStockActivity(db, sessionId, { ids: correctionIds, limit: 100 })).reverse() : [];

  const linkId = item.reversesTransactionId ?? item.reversedById;
  const undoLink = linkId ? ((await listStockActivity(db, sessionId, { ids: [linkId], limit: 1 }))[0] ?? null) : null;
  const correctable = ["CONSUME", "RECEIVE", "WASTE"].includes(item.type) && !item.reversedById;
  const effectiveLines = item.lines.map((line) => {
    let current = dec(line.baseQuantity);
    const history: TransactionDetail["effectiveLines"][number]["history"] = [];
    for (const c of corrections) {
      for (const cl of c.lines.filter((x) => x.correctsLineId === line.lineId)) {
        const signed = dec(cl.baseQuantity).times(cl.direction === line.direction ? 1 : -1);
        const next = current.plus(signed);
        history.push({ correctionId: c.id, at: c.at, previous: current.toString(), next: next.toString(), difference: signed.toString() });
        current = next;
      }
    }
    return {
      ...line,
      currentQuantity: current.toString(),
      currentCost: line.unitCost ? money(current.times(line.unitCost)).toString() : null,
      history,
      canCorrect: correctable,
    };
  });

  const priced = effectiveLines.filter((l) => l.currentCost !== null);
  const totalCost = priced.length === effectiveLines.length && priced.length ? money(sum(priced.map((l) => dec(l.currentCost!)))).toString() : null;
  let serviceCost: string | null = null;
  if (item.serviceReference && (item.type === "CONSUME" || original?.type === "CONSUME")) {
    const [svc] = await db
      .select({ id: s.services.id })
      .from(s.services)
      .where(and(eq(s.services.sessionId, sessionId), eq(s.services.reference, item.serviceReference)))
      .limit(1);
    if (svc) serviceCost = money(await getServiceCost(db, sessionId, svc.id)).toString();
  }
  return { item, original, undoLink, corrections, effectiveLines, totalCost, serviceCost };
}

/* --------------------------------------------------------------------- stock */

export type StockStatus = "ORDER_SOON" | "ENOUGH" | "CHECK";

export type StockItem = {
  code: string;
  name: string;
  shortName: string;
  variant: string | null;
  category: string;
  baseUnit: string;
  packUnit: string;
  packQuantity: string;
  balance: string;
  reorderPoint: string;
  rule: "USAGE" | "MINIMUM";
  status: StockStatus;
  statusLabel: string;
};

function statusOf(r: ReplenishmentInfo, cards: InsightCard[]): { status: StockStatus; label: string } {
  if (r.orderSoon) return { status: "ORDER_SOON", label: "Order soon" };
  if (cards.some((c) => c.productCode === r.code && (c.kind === "EXCESS" || c.kind === "MISMATCH"))) {
    return { status: "CHECK", label: cards.find((c) => c.productCode === r.code && c.kind === "MISMATCH") ? "Check count" : "Check stock" };
  }
  return { status: "ENOUGH", label: "Enough stock" };
}

export async function listStock(db: DbLike, sessionId: string, now = new Date()) {
  const bundle = await computeInsights(db, sessionId, now);
  const items: StockItem[] = bundle.replenishment.map((r) => {
    const p = bundle.catalog.find((x) => x.id === r.productId)!;
    const st = statusOf(r, bundle.cards);
    return {
      code: r.code,
      name: r.name,
      shortName: r.shortName,
      variant: p.variant,
      category: p.category,
      baseUnit: r.baseUnit,
      packUnit: p.packUnit,
      packQuantity: p.packQuantity,
      balance: r.balance.toString(),
      reorderPoint: r.reorderPoint.toDecimalPlaces(1).toString(),
      rule: r.rule,
      status: st.status,
      statusLabel: st.label,
    };
  });
  return { items, cards: bundle.cards };
}

export async function getProductDetail(db: DbLike, sessionId: string, code: string, now = new Date()) {
  const bundle = await computeInsights(db, sessionId, now);
  const p = bundle.catalog.find((x) => x.code === code);
  if (!p) return null;
  const r = bundle.replenishment.find((x) => x.code === code)!;
  const st = statusOf(r, bundle.cards);

  const todayFrom = businessDayStart(now, 0);
  const todayUsage = sum((await amountsByProductDay(db, sessionId, "CONSUME", todayFrom, throughNow(now))).filter((u) => u.productId === p.id).map((u) => u.quantity));
  const usage30 = sum(
    (await amountsByProductDay(db, sessionId, "CONSUME", businessDayStart(now, -EXCESS_LOOKBACK_DAYS), throughNow(now)))
      .filter((u) => u.productId === p.id)
      .map((u) => u.quantity),
  );
  const waste = (await wasteEvents(db, sessionId, businessDayStart(now, -90), throughNow(now))).filter((w) => w.productId === p.id);
  const history = await listStockActivity(db, sessionId, { productId: p.id, limit: 40 });

  const avg = r.avgDaily;
  const usageSentence =
    r.usage7.gt(0)
      ? `${fmtQty(r.usage7, p.baseUnit)} used in the last ${USAGE_WINDOW_DAYS} full days.${avg ? ` That is about ${fmtQty(avg, p.baseUnit)} a day.` : " That is not enough history to estimate daily use yet."}`
      : `No use was recorded in the last ${USAGE_WINDOW_DAYS} full days.`;

  return {
    product: {
      code: p.code,
      name: p.name,
      shortName: p.shortName,
      variant: p.variant,
      category: p.category,
      baseUnit: p.baseUnit,
      packUnit: p.packUnit,
      packQuantity: p.packQuantity,
      unitCost: p.unitCost,
      supplierName: p.supplierName,
      leadDays: p.leadDays,
      minStock: p.minStock,
      safetyStock: p.safetyStock,
      aliases: p.aliases,
      units: p.units,
    },
    balance: r.balance.toString(),
    status: st.status,
    statusLabel: st.label,
    replenishment: {
      rule: r.rule,
      sufficientHistory: r.sufficientHistory,
      avgDaily: avg?.toDecimalPlaces(2).toString() ?? null,
      reorderPoint: r.reorderPoint.toDecimalPlaces(1).toString(),
      usage7: r.usage7.toString(),
      usageDays: r.usageDays,
      daysOfCover: r.daysOfCover?.toDecimalPlaces(1).toString() ?? null,
      suggestion: r.suggestion,
      orderSoon: r.orderSoon,
    },
    usageChart: r.dailyUsage.map((d) => ({ day: d.day, quantity: d.quantity.toString() })),
    usageSentence,
    todayUsage: todayUsage.toString(),
    usage30: usage30.toString(),
    waste: waste.map((w) => ({ transactionId: w.transactionId, at: w.at.toISOString(), quantity: w.quantity.toString(), cost: money(w.cost).toString(), reason: w.reason })),
    history,
    cards: bundle.cards.filter((c) => c.productCode === code),
  };
}

function fmtQty(value: Decimal, unit: string) {
  const v = value.toDecimalPlaces(1).toString();
  return `${formatNumber(v)} ${unitLabel(unit, v)}`;
}

/* ----------------------------------------------------------------- dashboard */

export async function getDashboard(db: DbLike, sessionId: string, now = new Date()) {
  const bundle = await computeInsights(db, sessionId, now);
  const weekFrom = businessDayStart(now, -6);
  const usage = await amountsByProductDay(db, sessionId, "CONSUME", weekFrom, throughNow(now));
  const weekCost = money(sum(usage.map((u) => u.cost)));

  const byCategory = new Map<string, Decimal>();
  const byProduct = new Map<string, Decimal>();
  for (const u of usage) {
    const p = bundle.catalog.find((x) => x.id === u.productId)!;
    byCategory.set(p.category, (byCategory.get(p.category) ?? ZERO).plus(u.cost));
    byProduct.set(p.shortName, (byProduct.get(p.shortName) ?? ZERO).plus(u.cost));
  }
  const spendByCategory = [...byCategory.entries()]
    .map(([category, cost]) => ({ category, cost: money(cost).toString() }))
    .filter((x) => Number(x.cost) > 0)
    .sort((a, b) => Number(b.cost) - Number(a.cost));
  const topProduct = [...byProduct.entries()].sort((a, b) => b[1].comparedTo(a[1]))[0];

  const stockHealth = bundle.replenishment.map((r) => {
    const st = statusOf(r, bundle.cards);
    // Bar scale: the marker at 50% is the order level; a full bar is twice the order level or more.
    const ratio = r.reorderPoint.gt(0) ? Decimal.min(r.balance.div(r.reorderPoint.times(2)), 1).toNumber() : 1;
    return {
      code: r.code,
      name: r.shortName,
      balance: r.balance.toString(),
      baseUnit: r.baseUnit,
      reorderPoint: r.reorderPoint.toDecimalPlaces(1).toString(),
      ratio,
      status: st.status,
      statusLabel: st.label,
    };
  });

  // Where money needs a look, from recorded values only: waste cost and stock sitting unused.
  const { wasted, idle } = moneyToLookAt(bundle.cards);
  const runningOut = bundle.cards.filter((c) => c.kind === "ORDER_SOON").map((c) => c.productName);
  const unrecorded = bundle.cards.filter((c) => c.kind === "MISSING_ENTRY").map((c) => c.productName);

  return {
    business: { name: BUSINESS.name, sampleLabel: BUSINESS.sampleLabel },
    readiness: bundle.readiness,
    moneyWatch: {
      total: wasted.plus(idle).toString(),
      wasted: wasted.toString(),
      idle: idle.toString(),
      idleProducts: bundle.cards.filter((c) => c.kind === "EXCESS").map((c) => c.productName),
      runningOut,
      unrecorded,
    },
    productsTracked: bundle.catalog.filter((p) => p.active).length,
    thingsToCheck: bundle.cards.length,
    cards: bundle.cards,
    // Readiness is already the Home hero, so the attention slot shows the next most important card.
    priority: bundle.cards.find((c) => c.kind !== "READINESS") ?? null,
    week: {
      from: businessDateKey(weekFrom),
      to: businessDateKey(now),
      cost: weekCost.toString(),
      topProduct: topProduct ? { name: topProduct[0], cost: money(topProduct[1]).toString() } : null,
      topCategory: spendByCategory[0] ?? null,
    },
    spendByCategory,
    stockHealth,
    recentActivity: await listActivity(db, sessionId, { limit: 5, now }),
  };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductDetail>>>;
