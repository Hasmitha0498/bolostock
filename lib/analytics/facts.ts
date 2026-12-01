import "server-only";
import { sql } from "drizzle-orm";
import type { DbLike } from "@/lib/db/client";
import { Decimal, dec } from "@/lib/decimal";
import { notReversed } from "@/lib/ledger/catalog";
import { BUSINESS_TIME_ZONE } from "@/lib/time";

/**
 * Ledger facts used by every chart and card.
 * Corrections are attributed to the movement they correct (same day, same type),
 * so a corrected usage counts as the corrected amount, not twice.
 * Undone entries count as never having happened: the undone entry (or the entry its correction
 * changes) and the REVERSE entry are both left out.
 */
const FACTS = (sessionId: string) => sql`
  SELECT l.product_id,
         l.base_quantity,
         l.direction,
         l.unit_cost_snapshot,
         COALESCE(l.waste_reason, ol.waste_reason) AS waste_reason,
         COALESCE(o.type, t.type) AS effective_type,
         COALESCE(o.confirmed_at, t.confirmed_at) AS effective_at,
         COALESCE(o.service_id, t.service_id) AS effective_service_id,
         COALESCE(o.id, t.id) AS effective_transaction_id
  FROM inventory_lines l
  JOIN inventory_transactions t ON t.id = l.transaction_id
  LEFT JOIN inventory_transactions o ON o.id = t.corrects_transaction_id
  LEFT JOIN inventory_lines ol ON ol.id = l.corrects_line_id
  WHERE l.session_id = ${sessionId}
    AND t.type <> 'REVERSE'
    AND ${notReversed(sql`t.id`)}
    AND ${notReversed(sql`COALESCE(o.id, t.id)`)}
`;

export type DailyAmount = { productId: string; day: string; quantity: Decimal; cost: Decimal };

/** Net recorded amount per product per business day for one movement type (CONSUME or WASTE). */
export async function amountsByProductDay(
  db: DbLike,
  sessionId: string,
  type: "CONSUME" | "WASTE" | "RECEIVE",
  from: Date,
  to: Date,
): Promise<DailyAmount[]> {
  const sign = type === "RECEIVE" ? sql`1` : sql`-1`;
  const result = await db.execute(sql`
    WITH f AS (${FACTS(sessionId)})
    SELECT product_id,
           to_char((effective_at AT TIME ZONE ${BUSINESS_TIME_ZONE})::date, 'YYYY-MM-DD') AS day,
           SUM(${sign} * direction * base_quantity) AS quantity,
           SUM(${sign} * direction * base_quantity * COALESCE(unit_cost_snapshot, 0)) AS cost
    FROM f
    WHERE effective_type = ${type} AND effective_at >= ${from.toISOString()} AND effective_at < ${to.toISOString()}
    GROUP BY product_id, day
  `);
  return (result.rows as Array<Record<string, string>>).map((r) => ({
    productId: r.product_id,
    day: r.day,
    quantity: dec(r.quantity),
    cost: dec(r.cost),
  }));
}

export type WasteFact = {
  transactionId: string;
  productId: string;
  at: Date;
  quantity: Decimal;
  cost: Decimal;
  reason: string | null;
};

/** Confirmed waste events (net of corrections) in a period. Never inferred from anything else. */
export async function wasteEvents(db: DbLike, sessionId: string, from: Date, to: Date): Promise<WasteFact[]> {
  const result = await db.execute(sql`
    WITH f AS (${FACTS(sessionId)})
    SELECT effective_transaction_id, product_id, MIN(effective_at) AS at,
           SUM(-direction * base_quantity) AS quantity,
           SUM(-direction * base_quantity * COALESCE(unit_cost_snapshot, 0)) AS cost,
           MAX(waste_reason) AS reason
    FROM f
    WHERE effective_type = 'WASTE' AND effective_at >= ${from.toISOString()} AND effective_at < ${to.toISOString()}
    GROUP BY effective_transaction_id, product_id
    HAVING SUM(-direction * base_quantity) > 0
    ORDER BY at DESC
  `);
  return (result.rows as Array<Record<string, string>>).map((r) => ({
    transactionId: r.effective_transaction_id,
    productId: r.product_id,
    at: new Date(r.at),
    quantity: dec(r.quantity),
    cost: dec(r.cost),
    reason: r.reason ?? null,
  }));
}

/** First recorded movement per product: how far back the history goes. */
export async function firstMovementByProduct(db: DbLike, sessionId: string): Promise<Map<string, Date>> {
  const result = await db.execute(sql`
    SELECT l.product_id, MIN(t.confirmed_at) AS first_at
    FROM inventory_lines l JOIN inventory_transactions t ON t.id = l.transaction_id
    WHERE l.session_id = ${sessionId}
    GROUP BY l.product_id
  `);
  const map = new Map<string, Date>();
  for (const r of result.rows as Array<Record<string, string>>) map.set(r.product_id, new Date(r.first_at));
  return map;
}

/** Recorded product cost per service in a period. */
export async function serviceCosts(db: DbLike, sessionId: string, from: Date, to: Date) {
  const result = await db.execute(sql`
    WITH f AS (${FACTS(sessionId)})
    SELECT s.reference, e.name AS employee_name, MIN(f.effective_at) AS at,
           SUM(-f.direction * f.base_quantity * COALESCE(f.unit_cost_snapshot, 0)) AS cost
    FROM f
    JOIN services s ON s.id = f.effective_service_id
    LEFT JOIN employees e ON e.id = s.employee_id
    WHERE f.effective_type = 'CONSUME' AND f.effective_at >= ${from.toISOString()} AND f.effective_at < ${to.toISOString()}
    GROUP BY s.reference, e.name
    ORDER BY at DESC
  `);
  return (result.rows as Array<Record<string, string>>).map((r) => ({
    reference: r.reference,
    employeeName: r.employee_name ?? null,
    at: new Date(r.at),
    cost: dec(r.cost),
  }));
}

/**
 * Recorded use per entry (one service or usage entry) for each product, net of corrections.
 * Returns the median and how many entries it is based on.
 */
export async function typicalUsePerEntry(
  db: DbLike,
  sessionId: string,
  productIds: string[],
  from: Date,
  to: Date,
): Promise<Map<string, { median: Decimal; count: number }>> {
  const map = new Map<string, { median: Decimal; count: number }>();
  if (productIds.length === 0) return map;
  const result = await db.execute(sql`
    WITH f AS (${FACTS(sessionId)})
    SELECT product_id, effective_transaction_id, SUM(-direction * base_quantity) AS quantity
    FROM f
    WHERE effective_type = 'CONSUME'
      AND effective_at >= ${from.toISOString()} AND effective_at < ${to.toISOString()}
      AND product_id IN (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})
    GROUP BY product_id, effective_transaction_id
    HAVING SUM(-direction * base_quantity) > 0
  `);
  const byProduct = new Map<string, Decimal[]>();
  for (const r of result.rows as Array<Record<string, string>>) {
    byProduct.set(r.product_id, [...(byProduct.get(r.product_id) ?? []), dec(r.quantity)]);
  }
  for (const [productId, values] of byProduct) {
    const sorted = values.sort((a, b) => a.comparedTo(b));
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : sorted[mid - 1].plus(sorted[mid]).div(2);
    map.set(productId, { median, count: sorted.length });
  }
  return map;
}
