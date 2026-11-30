import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import * as s from "@/db/schema";
import type { Db } from "@/lib/db/client";
import { LedgerError } from "@/lib/ledger/commit";
import { addMinutes, businessDayStart } from "@/lib/time";

/**
 * The small, secondary plan editor: change how many appointments of a service type are
 * booked tomorrow, and the salon's material estimate per appointment. Never touches stock.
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
      const refs = await tx.select({ reference: s.services.reference }).from(s.services).where(eq(s.services.sessionId, sessionId));
      const next = Math.max(0, ...refs.map((r) => Number(r.reference)).filter(Number.isFinite)) + 1;
      const already = await tx
        .select({ id: s.services.id })
        .from(s.services)
        .where(and(eq(s.services.sessionId, sessionId), gte(s.services.scheduledAt, from), lt(s.services.scheduledAt, to)));
      if (already.length >= 20) throw new LedgerError("PLAN_FULL", "That's the most appointments this demo plan can hold.", 400);
      await tx.insert(s.services).values({
        sessionId,
        reference: String(next),
        serviceType: input.serviceType,
        status: "BOOKED",
        scheduledAt: addMinutes(from, 10 * 60 + already.length * 45),
      });
      return { reference: String(next) };
    }
    const [latest] = await tx
      .select({ id: s.services.id, reference: s.services.reference })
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
    return { reference: latest.reference };
  });
}

export async function setRequirement(db: Db, sessionId: string, input: z.infer<typeof requirementChangeSchema>, now = new Date()) {
  const text = String(input.quantity).trim();
  if (!/^\d+(\.\d{1,3})?$/.test(text) || Number(text) <= 0 || Number(text) > 100000) {
    throw new LedgerError("INVALID_QUANTITY", "Please enter an amount above zero.", 400);
  }
  const [product] = await db
    .select({ id: s.products.id })
    .from(s.products)
    .where(and(eq(s.products.sessionId, sessionId), eq(s.products.code, input.productId)))
    .limit(1);
  if (!product) throw new LedgerError("PRODUCT_NOT_FOUND", "We couldn't find that product.", 404);
  await db
    .insert(s.serviceMaterialRequirements)
    .values({ sessionId, serviceType: input.serviceType, productId: product.id, quantity: text, updatedAt: now })
    .onConflictDoUpdate({
      target: [s.serviceMaterialRequirements.sessionId, s.serviceMaterialRequirements.serviceType, s.serviceMaterialRequirements.productId],
      set: { quantity: text, updatedAt: now },
    });
  return { serviceType: input.serviceType, productId: input.productId, quantity: text };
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
