import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import * as s from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { LedgerError } from "@/lib/ledger/commit";
import { nextServiceReference } from "@/lib/plan/commit";
import type { RecipeAudit } from "@/lib/plan/types";
import { addMinutes, businessDayStart } from "@/lib/time";

/**
 * The small, secondary plan editor: change how many appointments of a service type are
 * booked tomorrow, and the salon's material estimate per appointment. Never touches stock.
 * Bookings, cancellations and estimate changes made here are recorded in `plan_changes` with source SCREEN.
 */

export const appointmentChangeSchema = z.object({ serviceType: z.string().trim().min(1).max(80), change: z.union([z.literal(1), z.literal(-1)]) });
export const requirementChangeSchema = z.object({
  serviceType: z.string().trim().min(1).max(80),
  productId: z.string().trim().max(100),
  quantity: z.union([z.number(), z.string()]),
});

export async function changeAppointments(db: Db, sessionId: string, input: z.infer<typeof appointmentChangeSchema>, now = new Date()) {
  const from = businessDayStart(now, 1);
  const to = businessDayStart(now, 2);
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR UPDATE`);
    if (input.change === 1) {
      const known = await tx
        .select({ id: s.serviceMaterialRequirements.id })
        .from(s.serviceMaterialRequirements)
        .where(and(eq(s.serviceMaterialRequirements.sessionId, sessionId), eq(s.serviceMaterialRequirements.serviceType, input.serviceType)))
        .limit(1);
      if (!known.length) throw new LedgerError("UNKNOWN_SERVICE_TYPE", "Add what this service usually uses before booking it.", 400);
      const next = await nextServiceReference(tx, sessionId);
      const already = await tx
        .select({ id: s.services.id })
        .from(s.services)
        .where(and(eq(s.services.sessionId, sessionId), gte(s.services.scheduledAt, from), lt(s.services.scheduledAt, to)));
      if (already.length >= 20) throw new LedgerError("PLAN_FULL", "That's the most appointments this demo plan can hold.", 400);
      const scheduledAt = addMinutes(from, 10 * 60 + already.length * 45);
      const [created] = await tx
        .insert(s.services)
        .values({ sessionId, reference: String(next), serviceType: input.serviceType, status: "BOOKED", scheduledAt })
        .returning({ id: s.services.id });
      await tx.insert(s.planChanges).values({
        sessionId,
        kind: "BOOK",
        source: "SCREEN",
        serviceId: created.id,
        serviceType: input.serviceType,
        before: null,
        after: { reference: String(next), serviceType: input.serviceType, scheduledAt: scheduledAt.toISOString(), status: "BOOKED" },
        createdAt: now,
      });
      return { reference: String(next) };
    }
    const [latest] = await tx
      .select({ id: s.services.id, reference: s.services.reference, scheduledAt: s.services.scheduledAt })
      .from(s.services)
      .where(
        and(
          eq(s.services.sessionId, sessionId),
          eq(s.services.serviceType, input.serviceType),
          eq(s.services.status, "BOOKED"),
          gte(s.services.scheduledAt, from),
          lt(s.services.scheduledAt, to),
        ),
      )
      .orderBy(desc(s.services.scheduledAt))
      .limit(1);
    if (!latest) throw new LedgerError("NOTHING_TO_REMOVE", "There are no booked appointments of this type tomorrow.", 400);
    await tx.update(s.services).set({ status: "CANCELLED" }).where(eq(s.services.id, latest.id));
    const booking = { reference: latest.reference, serviceType: input.serviceType, scheduledAt: latest.scheduledAt?.toISOString() ?? null };
    await tx.insert(s.planChanges).values({
      sessionId,
      kind: "CANCEL",
      source: "SCREEN",
      serviceId: latest.id,
      serviceType: input.serviceType,
      before: { ...booking, status: "BOOKED" },
      after: { ...booking, status: "CANCELLED" },
      createdAt: now,
    });
    return { reference: latest.reference };
  });
}

export async function setRequirement(db: Db, sessionId: string, input: z.infer<typeof requirementChangeSchema>, now = new Date()) {
  const text = String(input.quantity).trim();
  if (!/^\d+(\.\d{1,3})?$/.test(text) || Number(text) <= 0 || Number(text) > 100000) {
    throw new LedgerError("INVALID_QUANTITY", "Please enter an amount above zero.", 400);
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM demo_sessions WHERE id = ${sessionId} FOR UPDATE`);
    const [product] = await tx
      .select({ id: s.products.id, code: s.products.code, shortName: s.products.shortName, baseUnit: s.products.baseUnit })
      .from(s.products)
      .where(and(eq(s.products.sessionId, sessionId), eq(s.products.code, input.productId)))
      .limit(1);
    if (!product) throw new LedgerError("PRODUCT_NOT_FOUND", "We couldn't find that product.", 404);
    const [previous] = await tx
      .select({ quantity: s.serviceMaterialRequirements.quantity })
      .from(s.serviceMaterialRequirements)
      .where(
        and(
          eq(s.serviceMaterialRequirements.sessionId, sessionId),
          eq(s.serviceMaterialRequirements.serviceType, input.serviceType),
          eq(s.serviceMaterialRequirements.productId, product.id),
        ),
      )
      .limit(1);
    await tx
      .insert(s.serviceMaterialRequirements)
      .values({ sessionId, serviceType: input.serviceType, productId: product.id, quantity: text, updatedAt: now })
      .onConflictDoUpdate({
        target: [s.serviceMaterialRequirements.sessionId, s.serviceMaterialRequirements.serviceType, s.serviceMaterialRequirements.productId],
        set: { quantity: text, updatedAt: now },
      });
    const estimate = (quantity: string | null): RecipeAudit => ({
      serviceType: input.serviceType,
      products: [{ productCode: product.code, productName: product.shortName, baseUnit: product.baseUnit, quantity }],
    });
    await tx.insert(s.planChanges).values({
      sessionId,
      kind: "RECIPE",
      source: "SCREEN",
      serviceType: input.serviceType,
      before: estimate(previous ? String(Number(previous.quantity)) : null),
      after: estimate(String(Number(text))),
      createdAt: now,
    });
    return { serviceType: input.serviceType, productId: input.productId, quantity: text };
  });
}

/** Tomorrow's booked appointments with their start times, earliest first. */
export async function listTomorrowBookings(db: Db, sessionId: string, now = new Date()) {
  return db
    .select({ reference: s.services.reference, serviceType: s.services.serviceType, scheduledAt: s.services.scheduledAt })
    .from(s.services)
    .where(
      and(
        eq(s.services.sessionId, sessionId),
        eq(s.services.status, "BOOKED"),
        gte(s.services.scheduledAt, businessDayStart(now, 1)),
        lt(s.services.scheduledAt, businessDayStart(now, 2)),
      ),
    )
    .orderBy(s.services.scheduledAt);
}

/** Estimates per service type, for the plan editor. */
export async function listRequirements(db: Db, sessionId: string) {
  return db
    .select({
      serviceType: s.serviceMaterialRequirements.serviceType,
      productId: s.products.code,
      productName: s.products.shortName,
      baseUnit: s.products.baseUnit,
      quantity: s.serviceMaterialRequirements.quantity,
    })
    .from(s.serviceMaterialRequirements)
    .innerJoin(s.products, eq(s.products.id, s.serviceMaterialRequirements.productId))
    .where(eq(s.serviceMaterialRequirements.sessionId, sessionId))
    .orderBy(s.serviceMaterialRequirements.serviceType, s.products.sortOrder);
}
