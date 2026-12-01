import "server-only";
import type { DbLike } from "@/lib/db/client";
import { Decimal, ZERO, dec, money, sum } from "@/lib/decimal";
import { getBalances, loadCatalog, type CatalogProduct } from "@/lib/ledger/catalog";
import { businessDateKey, businessDayStart } from "@/lib/time";
import { formatDateKey, formatRupees } from "@/lib/format";
import { amountsByProductDay } from "./facts";

/** Average daily use is measured over the last 7 full business days (today is excluded). */
export const USAGE_WINDOW_DAYS = 7;
/** A product needs recorded use on at least this many of those days before we estimate. */
export const MIN_USAGE_DAYS = 3;
/** Order suggestions aim to cover the supplier lead time plus this many days. */
export const PLANNING_COVER_DAYS = 14;

export type OrderSuggestion = {
  baseQuantity: string;
  packs: number;
  packUnit: string;
  packQuantity: string;
  coverDays: number;
  neededQuantity: string;
  calculation: string;
  /** Packs × pack size × catalogue unit cost, in rupees. Null when the catalogue has no cost. An estimate, not a quote. */
  estimatedCost: string | null;
  /** Business day the order would arrive if placed today (today + supplier lead time). */
  arrivesBy: string;
};

export type ReplenishmentInfo = {
  productId: string;
  code: string;
  name: string;
  shortName: string;
  category: string;
  baseUnit: string;
  balance: Decimal;
  usage7: Decimal;
  usageDays: number;
  dailyUsage: Array<{ day: string; quantity: Decimal }>;
  windowFrom: Date;
  windowTo: Date;
  sufficientHistory: boolean;
  avgDaily: Decimal | null;
  leadDays: number | null;
  safetyStock: Decimal;
  minStock: Decimal;
  reorderPoint: Decimal;
  rule: "USAGE" | "MINIMUM";
  orderSoon: boolean;
  daysOfCover: Decimal | null;
  suggestion: OrderSuggestion | null;
};

/** "About ₹2,800 at the catalogue price. Ordered today, it would arrive around Fri, 4 Dec." Only what the catalogue supports. */
export function orderNote(s: OrderSuggestion): string {
  const cost = s.estimatedCost ? `About ${formatRupees(s.estimatedCost)} at the catalogue price. ` : "";
  return `${cost}Ordered today, it would arrive around ${formatDateKey(s.arrivesBy)}.`;
}

function fmt(d: Decimal, dp = 1): string {
  return d.toDecimalPlaces(dp).toString();
}

export async function computeReplenishment(
  db: DbLike,
  sessionId: string,
  now: Date,
  preloaded?: { catalog?: CatalogProduct[]; balances?: Map<string, Decimal> },
): Promise<ReplenishmentInfo[]> {
  const catalog = preloaded?.catalog ?? (await loadCatalog(db, sessionId));
  const balances = preloaded?.balances ?? (await getBalances(db, sessionId));
  const windowFrom = businessDayStart(now, -USAGE_WINDOW_DAYS);
  const windowTo = businessDayStart(now, 0);
  const usage = await amountsByProductDay(db, sessionId, "CONSUME", windowFrom, windowTo);

  const days: string[] = [];
  for (let i = USAGE_WINDOW_DAYS; i >= 1; i--) days.push(businessDateKey(businessDayStart(now, -i)));

  return catalog
    .filter((p) => p.active)
    .map((p) => {
      const rows = usage.filter((u) => u.productId === p.id);
      const dailyUsage = days.map((day) => ({ day, quantity: rows.find((r) => r.day === day)?.quantity ?? ZERO }));
      const usage7 = sum(dailyUsage.map((d) => d.quantity));
      const usageDays = dailyUsage.filter((d) => d.quantity.gt(0)).length;
      const balance = balances.get(p.id) ?? ZERO;
      const safetyStock = dec(p.safetyStock);
      const minStock = dec(p.minStock);
      const sufficientHistory = usageDays >= MIN_USAGE_DAYS && p.leadDays !== null;
      const avgDaily = sufficientHistory ? usage7.div(USAGE_WINDOW_DAYS) : null;

      let reorderPoint: Decimal;
      let rule: "USAGE" | "MINIMUM";
      if (avgDaily && p.leadDays !== null) {
        reorderPoint = avgDaily.times(p.leadDays).plus(safetyStock);
        rule = "USAGE";
      } else {
        reorderPoint = minStock;
        rule = "MINIMUM";
      }
      const orderSoon = balance.lt(reorderPoint);
      const daysOfCover = avgDaily && avgDaily.gt(0) ? balance.div(avgDaily) : null;

      let suggestion: OrderSuggestion | null = null;
      if (orderSoon && avgDaily && p.leadDays !== null) {
        const coverDays = p.leadDays + PLANNING_COVER_DAYS;
        const target = avgDaily.times(coverDays).plus(safetyStock);
        const needed = Decimal.max(target.minus(balance), ZERO);
        const packQty = dec(p.packQuantity);
        const packs = needed.div(packQty).ceil().toNumber();
        if (packs > 0) {
          suggestion = {
            baseQuantity: packQty.times(packs).toString(),
            packs,
            packUnit: p.packUnit,
            packQuantity: p.packQuantity,
            coverDays,
            neededQuantity: needed.toDecimalPlaces(1).toString(),
            estimatedCost: p.unitCost === null ? null : money(packQty.times(packs).times(dec(p.unitCost))).toString(),
            arrivesBy: businessDateKey(businessDayStart(now, p.leadDays)),
            calculation:
              `${fmt(avgDaily)} ${p.baseUnit} a day × ${coverDays} days (${p.leadDays} days delivery + ${PLANNING_COVER_DAYS} days ahead)` +
              ` + ${fmt(safetyStock)} ${p.baseUnit} buffer - ${fmt(balance)} ${p.baseUnit} in stock = ${fmt(needed)} ${p.baseUnit}.` +
              ` Rounded up to ${packs} × ${p.packQuantity} ${p.baseUnit}.`,
          };
        }
      }

      return {
        productId: p.id,
        code: p.code,
        name: p.name,
        shortName: p.shortName,
        category: p.category,
        baseUnit: p.baseUnit,
        balance,
        usage7,
        usageDays,
        dailyUsage,
        windowFrom,
        windowTo,
        sufficientHistory,
        avgDaily,
        leadDays: p.leadDays,
        safetyStock,
        minStock,
        reorderPoint,
        rule,
        orderSoon,
        daysOfCover,
        suggestion,
      };
    });
}
