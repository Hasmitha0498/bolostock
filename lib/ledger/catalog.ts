import "server-only";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DbLike } from "@/lib/db/client";
import { Decimal, ZERO, dec } from "@/lib/decimal";
import { allowedUnits } from "./units";

export type CatalogProduct = {
  id: string;
  code: string;
  name: string;
  shortName: string;
  variant: string | null;
  category: string;
  aliases: string[];
  baseUnit: string;
  packUnit: string;
  packQuantity: string;
  wholeUnitsOnly: boolean;
  unitCost: string | null;
  supplierName: string | null;
  leadDays: number | null;
  minStock: string;
  safetyStock: string;
  active: boolean;
  sortOrder: number;
  units: string[];
};

export async function loadCatalog(db: DbLike, sessionId: string): Promise<CatalogProduct[]> {
  const rows = await db
    .select({ p: s.products, supplierName: s.suppliers.name, supplierLead: s.suppliers.leadDays })
    .from(s.products)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.products.supplierId))
    .where(eq(s.products.sessionId, sessionId))
    .orderBy(asc(s.products.sortOrder));
  return rows.map(({ p, supplierName, supplierLead }) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    shortName: p.shortName,
    variant: p.variant,
    category: p.category,
    aliases: p.aliases ?? [],
    baseUnit: p.baseUnit,
    packUnit: p.packUnit,
    packQuantity: dec(p.packQuantity).toString(),
    wholeUnitsOnly: p.wholeUnitsOnly,
    unitCost: p.unitCost === null ? null : dec(p.unitCost).toString(),
    supplierName: supplierName ?? null,
    leadDays: p.leadDays ?? supplierLead ?? null,
    minStock: dec(p.minStock).toString(),
    safetyStock: dec(p.safetyStock).toString(),
    active: p.active,
    sortOrder: p.sortOrder,
    units: allowedUnits({ ...p, packQuantity: dec(p.packQuantity).toString() }),
  }));
}

export async function loadEmployees(db: DbLike, sessionId: string) {
  return db
    .select({ id: s.employees.id, code: s.employees.code, name: s.employees.name, role: s.employees.role })
    .from(s.employees)
    .where(eq(s.employees.sessionId, sessionId))
    .orderBy(asc(s.employees.name));
}

export type ServiceRow = {
  id: string;
  reference: string;
  employeeId: string | null;
  employeeName: string | null;
  serviceType: string | null;
  scheduledAt: Date | null;
};

export async function loadServices(db: DbLike, sessionId: string): Promise<ServiceRow[]> {
  const rows = await db
    .select({
      id: s.services.id,
      reference: s.services.reference,
      employeeId: s.services.employeeId,
      employeeName: s.employees.name,
      serviceType: s.services.serviceType,
      scheduledAt: s.services.scheduledAt,
    })
    .from(s.services)
    .leftJoin(s.employees, eq(s.employees.id, s.services.employeeId))
    .where(eq(s.services.sessionId, sessionId));
  return rows
    .map((r) => ({ ...r, employeeName: r.employeeName ?? null }))
    .sort((a, b) => (b.scheduledAt?.getTime() ?? 0) - (a.scheduledAt?.getTime() ?? 0));
}

/** Locks product rows in a stable order so concurrent commits cannot both spend the same stock. */
export async function lockProducts(db: DbLike, sessionId: string, productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  const ids = [...new Set(productIds)].sort();
  await db
    .select({ id: s.products.id })
    .from(s.products)
    .where(and(eq(s.products.sessionId, sessionId), inArray(s.products.id, ids)))
    .orderBy(asc(s.products.id))
    .for("update");
}

/**
 * SQL condition: the transaction `id` has not been undone. Undone entries and their REVERSE
 * entries cancel out in balances (by direction), but analytics that read an entry's type
 * (usage, waste, receipts, service cost) must leave both out.
 */
export const notReversed = (id: SQL) => sql`NOT EXISTS (SELECT 1 FROM inventory_transactions r WHERE r.reverses_transaction_id = ${id})`;

/** Expected stock for each product: the sum of every confirmed ledger line. */
export async function getBalances(db: DbLike, sessionId: string, productIds?: string[]): Promise<Map<string, Decimal>> {
  const rows = await db
    .select({
      productId: s.inventoryLines.productId,
      balance: sql<string>`COALESCE(SUM(${s.inventoryLines.baseQuantity} * ${s.inventoryLines.direction}), 0)`,
    })
    .from(s.inventoryLines)
    .where(
      productIds && productIds.length
        ? and(eq(s.inventoryLines.sessionId, sessionId), inArray(s.inventoryLines.productId, productIds))
        : eq(s.inventoryLines.sessionId, sessionId),
    )
    .groupBy(s.inventoryLines.productId);
  const map = new Map<string, Decimal>();
  for (const r of rows) map.set(r.productId, dec(r.balance));
  if (productIds) for (const id of productIds) if (!map.has(id)) map.set(id, ZERO);
  return map;
}

/**
 * Recorded product cost for one service: usage lines plus any corrections to them,
 * each valued at the unit cost captured when it was saved. Undone entries don't count.
 */
export async function getServiceCost(db: DbLike, sessionId: string, serviceId: string): Promise<Decimal> {
  const result = await db.execute(sql`
    SELECT COALESCE(SUM(-l.direction * l.base_quantity * COALESCE(l.unit_cost_snapshot, 0)), 0) AS cost
    FROM inventory_lines l
    JOIN inventory_transactions t ON t.id = l.transaction_id
    LEFT JOIN inventory_transactions o ON o.id = t.corrects_transaction_id
    WHERE l.session_id = ${sessionId}
      AND COALESCE(o.service_id, t.service_id) = ${serviceId}
      AND COALESCE(o.type, t.type) = 'CONSUME'
      AND ${notReversed(sql`t.id`)} AND ${notReversed(sql`COALESCE(o.id, t.id)`)}
  `);
  return dec((result.rows[0] as { cost: string } | undefined)?.cost ?? "0");
}

/** Recorded value of one transaction including any corrections made to it (undone corrections don't count). */
export async function getTransactionValue(db: DbLike, sessionId: string, transactionId: string): Promise<Decimal> {
  const result = await db.execute(sql`
    SELECT COALESCE(SUM(l.base_quantity * COALESCE(l.unit_cost_snapshot, 0) *
      CASE WHEN l.direction = ol.direction OR ol.direction IS NULL THEN 1 ELSE -1 END), 0) AS value
    FROM inventory_lines l
    JOIN inventory_transactions t ON t.id = l.transaction_id
    LEFT JOIN inventory_lines ol ON ol.id = l.corrects_line_id
    WHERE l.session_id = ${sessionId}
      AND (t.id = ${transactionId} OR (t.corrects_transaction_id = ${transactionId} AND ${notReversed(sql`t.id`)}))
  `);
  return dec((result.rows[0] as { value: string } | undefined)?.value ?? "0");
}

export type OriginalLine = {
  lineId: string;
  transactionId: string;
  transactionType: string;
  confirmedAt: Date;
  serviceId: string | null;
  productId: string;
  direction: 1 | -1;
  baseQuantity: Decimal;
  /** Quantity after all corrections so far. */
  effectiveQuantity: Decimal;
  unitCost: string | null;
  wasteReason: string | null;
};

/** Original (non-correction) lines of entries that have not been undone, with their current corrected quantity. */
export async function loadOriginalLines(
  db: DbLike,
  sessionId: string,
  filter: { transactionIds?: string[]; serviceId?: string; productId?: string },
): Promise<OriginalLine[]> {
  const conditions = [sql`l.session_id = ${sessionId}`, sql`l.corrects_line_id IS NULL`, sql`t.type IN ('CONSUME','RECEIVE','WASTE')`, notReversed(sql`t.id`)];
  if (filter.transactionIds?.length) {
    conditions.push(sql`t.id IN (${sql.join(filter.transactionIds.map((id) => sql`${id}`), sql`, `)})`);
  }
  if (filter.serviceId) conditions.push(sql`t.service_id = ${filter.serviceId}`);
  if (filter.productId) conditions.push(sql`l.product_id = ${filter.productId}`);
  const result = await db.execute(sql`
    SELECT l.id AS line_id, t.id AS transaction_id, t.type, t.confirmed_at, t.service_id, l.product_id,
           l.direction, l.base_quantity, l.unit_cost_snapshot, l.waste_reason,
           l.base_quantity + COALESCE((
             SELECT SUM(CASE WHEN c.direction = l.direction THEN c.base_quantity ELSE -c.base_quantity END)
             FROM inventory_lines c WHERE c.corrects_line_id = l.id AND ${notReversed(sql`c.transaction_id`)}
           ), 0) AS effective_quantity
    FROM inventory_lines l
    JOIN inventory_transactions t ON t.id = l.transaction_id
    WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY t.confirmed_at DESC
  `);
  return (result.rows as Array<Record<string, unknown>>).map((r) => ({
    lineId: String(r.line_id),
    transactionId: String(r.transaction_id),
    transactionType: String(r.type),
    confirmedAt: new Date(r.confirmed_at as string),
    serviceId: (r.service_id as string | null) ?? null,
    productId: String(r.product_id),
    direction: Number(r.direction) as 1 | -1,
    baseQuantity: dec(r.base_quantity as string),
    effectiveQuantity: dec(r.effective_quantity as string),
    unitCost: r.unit_cost_snapshot === null || r.unit_cost_snapshot === undefined ? null : dec(r.unit_cost_snapshot as string).toString(),
    wasteReason: (r.waste_reason as string | null) ?? null,
  }));
}
