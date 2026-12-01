import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DbLike } from "@/lib/db/client";
import { addMinutes, businessDayStart } from "@/lib/time";
import { EMPLOYEES, PRODUCTS, SERVICE_REQUIREMENTS, SUPPLIERS, buildSeedPlan } from "./fixture";

/**
 * Copies the Saluna Studio baseline into one demo session.
 * History timestamps are placed relative to `now`, so "yesterday" in the
 * sample is always the visitor's yesterday.
 */
export async function seedSession(db: DbLike, sessionId: string, now: Date): Promise<void> {
  const plan = buildSeedPlan();

  const supplierIds = new Map(SUPPLIERS.map((x) => [x.code, randomUUID()]));
  const employeeIds = new Map(EMPLOYEES.map((x) => [x.code, randomUUID()]));
  const productIds = new Map(PRODUCTS.map((x) => [x.code, randomUUID()]));
  const serviceIds = new Map(plan.services.map((x) => [x.reference, randomUUID()]));
  const at = (dayOffset: number, minuteOfDay: number) => addMinutes(businessDayStart(now, dayOffset), minuteOfDay);

  await db.insert(s.suppliers).values(
    SUPPLIERS.map((x) => ({ id: supplierIds.get(x.code)!, sessionId, code: x.code, name: x.name, leadDays: x.leadDays })),
  );
  await db.insert(s.employees).values(
    EMPLOYEES.map((x) => ({ id: employeeIds.get(x.code)!, sessionId, code: x.code, name: x.name, role: x.role })),
  );
  await db.insert(s.products).values(
    PRODUCTS.map((p, i) => ({
      id: productIds.get(p.code)!,
      sessionId,
      code: p.code,
      name: p.name,
      shortName: p.shortName,
      variant: p.variant,
      category: p.category,
      aliases: p.aliases,
      baseUnit: p.baseUnit,
      packUnit: p.packUnit,
      packQuantity: p.packQuantity,
      wholeUnitsOnly: p.wholeUnitsOnly,
      unitCost: p.unitCost,
      supplierId: supplierIds.get(p.supplier)!,
      leadDays: p.leadDays,
      minStock: p.minStock,
      safetyStock: p.safetyStock,
      sortOrder: i,
    })),
  );
  await db.insert(s.services).values(
    plan.services.map((x) => ({
      id: serviceIds.get(x.reference)!,
      sessionId,
      reference: x.reference,
      employeeId: employeeIds.get(x.employee)!,
      serviceType: x.serviceType,
      // A service booked for today is placed in the recent past (never in the future and never
      // before today), so the visitor always arrives after it has started. Just after midnight
      // IST it sits at 00:00, which is still today and not after now.
      scheduledAt:
        x.dayOffset === 0
          ? new Date(Math.max(businessDayStart(now, 0).getTime(), Math.min(at(0, x.minuteOfDay).getTime(), now.getTime() - 30 * 60_000)))
          : at(x.dayOffset, x.minuteOfDay),
    })),
  );

  await db.insert(s.serviceMaterialRequirements).values(
    SERVICE_REQUIREMENTS.map((r) => ({ sessionId, serviceType: r.serviceType, productId: productIds.get(r.product)!, quantity: r.quantity, updatedAt: now })),
  );

  const txRows: (typeof s.inventoryTransactions.$inferInsert)[] = [];
  const lineRows: (typeof s.inventoryLines.$inferInsert)[] = [];
  for (const t of plan.transactions) {
    const id = randomUUID();
    const confirmedAt = at(t.dayOffset, t.minuteOfDay);
    txRows.push({
      id,
      sessionId,
      type: t.type,
      actorId: t.actor ? employeeIds.get(t.actor)! : null,
      serviceId: t.service ? serviceIds.get(t.service)! : null,
      source: "SAMPLE",
      note: t.note,
      confirmedAt,
      createdAt: confirmedAt,
    });
    for (const l of t.lines) {
      const p = PRODUCTS.find((x) => x.code === l.product)!;
      lineRows.push({
        transactionId: id,
        sessionId,
        productId: productIds.get(l.product)!,
        enteredQuantity: l.enteredQuantity,
        enteredUnit: l.enteredUnit,
        baseQuantity: l.baseQuantity,
        direction: l.direction,
        unitCostSnapshot: p.unitCost,
        wasteReason: l.wasteReason ?? null,
      });
    }
  }
  await db.insert(s.inventoryTransactions).values(txRows);
  await db.insert(s.inventoryLines).values(lineRows);
}

/** Removes every record belonging to a session, keeping the session row itself. */
export async function clearSessionData(db: DbLike, sessionId: string): Promise<void> {
  await db.delete(s.demoDrafts).where(eq(s.demoDrafts.sessionId, sessionId));
  await db.delete(s.planChanges).where(eq(s.planChanges.sessionId, sessionId));
  await db.delete(s.physicalCounts).where(eq(s.physicalCounts.sessionId, sessionId));
  await db.delete(s.inventoryLines).where(eq(s.inventoryLines.sessionId, sessionId));
  // Undo entries and corrections reference their originals, so remove them first (undo entries can reference corrections).
  await db
    .delete(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.sessionId, sessionId), isNotNull(s.inventoryTransactions.reversesTransactionId)));
  await db
    .delete(s.inventoryTransactions)
    .where(and(eq(s.inventoryTransactions.sessionId, sessionId), isNotNull(s.inventoryTransactions.correctsTransactionId)));
  await db.delete(s.inventoryTransactions).where(eq(s.inventoryTransactions.sessionId, sessionId));
  await db.delete(s.serviceMaterialRequirements).where(eq(s.serviceMaterialRequirements.sessionId, sessionId));
  await db.delete(s.services).where(eq(s.services.sessionId, sessionId));
  await db.delete(s.products).where(eq(s.products.sessionId, sessionId));
  await db.delete(s.employees).where(eq(s.employees.sessionId, sessionId));
  await db.delete(s.suppliers).where(eq(s.suppliers.sessionId, sessionId));
}
