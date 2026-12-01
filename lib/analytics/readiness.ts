import "server-only";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DbLike } from "@/lib/db/client";
import { Decimal, ZERO, dec, sum } from "@/lib/decimal";
import { formatNumber, unitLabel } from "@/lib/format";
import { getBalances, loadCatalog } from "@/lib/ledger/catalog";
import { businessDateKey, businessDayStart } from "@/lib/time";

/**
 * Tomorrow's readiness: do tomorrow's booked services have the materials they are expected to need?
 *
 *   required(product)  = Σ appointments × the salon's planning estimate per appointment
 *   available(product) = expected stock from the confirmed ledger (same balances as everywhere else)
 *   shortage           = max(0, required − available)
 *
 * Read-only. A what-if adds hypothetical appointments to the count only; nothing is booked or saved.
 */

export type ReadinessStatus = "COVERED" | "AT_RISK" | "NEEDS_CHECKING" | "NOTHING_PLANNED";

export type ReadinessLine = {
  productCode: string;
  productName: string;
  baseUnit: string;
  required: string;
  available: string;
  shortage: string;
  surplus: string;
  leadDays: number | null;
  supplierName: string | null;
  packUnit: string;
  packQuantity: string;
  /** Breakdown: which planned services need this product. */
  needs: Array<{ serviceType: string; appointments: number; perAppointment: string }>;
};

export type Readiness = {
  date: string;
  status: ReadinessStatus;
  hypothetical: { serviceType: string; count: number } | null;
  services: Array<{ serviceType: string; appointments: number; references: string[]; hasEstimates: boolean }>;
  /** Tomorrow's booked appointments whose use is already recorded: done, so not counted again as demand. */
  alreadyRecorded: string[];
  /** Tomorrow's real BOOKED appointments behind `services`, earliest first (never the hypothetical extra). */
  bookings: Array<{ reference: string; serviceType: string; scheduledAt: string }>;
  lines: ReadinessLine[];
  /** Planned service types with no material estimates, so they can't be checked. */
  missingEstimates: string[];
  headline: string;
  summary: string;
  actions: string[];
  calculation: string[];
};

const qty = (v: Decimal | string, unit: string) => {
  const s = dec(v).toDecimalPlaces(1).toString();
  return `${formatNumber(s)} ${unitLabel(unit, s)}`;
};

/**
 * "100 g of bleach powder", but "40 foil sheets" rather than "40 sheets of foil sheets"
 * when the product's name already ends with its unit.
 */
export function amountOf(v: Decimal | string, unit: string, productName: string) {
  const s = dec(v).toDecimalPlaces(1).toString();
  const name = productName.toLowerCase();
  const label = unitLabel(unit, s).toLowerCase();
  const singular = unitLabel(unit, "1").toLowerCase();
  if (name.endsWith(label) || name.endsWith(singular)) return `${formatNumber(s)} ${name}`;
  return `${qty(v, unit)} of ${name}`;
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export async function computeReadiness(
  db: DbLike,
  sessionId: string,
  now = new Date(),
  opts: { extra?: { serviceType: string; count: number } } = {},
): Promise<Readiness> {
  const from = businessDayStart(now, 1);
  const to = businessDayStart(now, 2);

  const bookedAll = await db
    .select({ id: s.services.id, reference: s.services.reference, serviceType: s.services.serviceType, scheduledAt: s.services.scheduledAt })
    .from(s.services)
    .where(and(eq(s.services.sessionId, sessionId), eq(s.services.status, "BOOKED"), gte(s.services.scheduledAt, from), lt(s.services.scheduledAt, to)))
    .orderBy(asc(s.services.scheduledAt), asc(s.services.reference));

  // Policy: a booked appointment whose use is already recorded (and not undone) is done. Its stock has already left
  // the recorded balance, so counting its estimate again would count the same material twice.
  const done = new Set<string>();
  if (bookedAll.length) {
    const used = await db
      .select({ id: s.inventoryTransactions.id, serviceId: s.inventoryTransactions.serviceId })
      .from(s.inventoryTransactions)
      .where(
        and(
          eq(s.inventoryTransactions.sessionId, sessionId),
          eq(s.inventoryTransactions.type, "CONSUME"),
          inArray(s.inventoryTransactions.serviceId, bookedAll.map((b) => b.id)),
        ),
      );
    if (used.length) {
      const undone = await db
        .select({ id: s.inventoryTransactions.reversesTransactionId })
        .from(s.inventoryTransactions)
        .where(and(eq(s.inventoryTransactions.sessionId, sessionId), inArray(s.inventoryTransactions.reversesTransactionId, used.map((u) => u.id))));
      const undoneIds = new Set(undone.map((u) => u.id));
      for (const u of used) if (u.serviceId && !undoneIds.has(u.id)) done.add(u.serviceId);
    }
  }
  const booked = bookedAll.filter((b) => !done.has(b.id));
  const alreadyRecorded = bookedAll.filter((b) => done.has(b.id)).map((b) => b.reference);

  const requirements = await db
    .select({ serviceType: s.serviceMaterialRequirements.serviceType, productId: s.serviceMaterialRequirements.productId, quantity: s.serviceMaterialRequirements.quantity })
    .from(s.serviceMaterialRequirements)
    .where(eq(s.serviceMaterialRequirements.sessionId, sessionId));

  // Count appointments per service type, plus any hypothetical extra.
  const counts = new Map<string, { appointments: number; references: string[] }>();
  for (const b of booked) {
    const type = b.serviceType ?? "Service";
    const c = counts.get(type) ?? { appointments: 0, references: [] };
    c.appointments += 1;
    c.references.push(b.reference);
    counts.set(type, c);
  }
  const extra = opts.extra && opts.extra.count > 0 ? opts.extra : null;
  if (extra) {
    const c = counts.get(extra.serviceType) ?? { appointments: 0, references: [] };
    c.appointments += extra.count;
    counts.set(extra.serviceType, c);
  }

  const catalog = await loadCatalog(db, sessionId);
  const services = [...counts.entries()].map(([serviceType, c]) => ({
    serviceType,
    appointments: c.appointments,
    references: c.references,
    hasEstimates: requirements.some((r) => r.serviceType === serviceType),
  }));
  const missingEstimates = services.filter((x) => !x.hasEstimates).map((x) => x.serviceType);

  const productIds = [...new Set(requirements.filter((r) => counts.has(r.serviceType)).map((r) => r.productId))];
  const balances = await getBalances(db, sessionId, productIds);

  const lines: ReadinessLine[] = productIds
    .map((id) => {
      const p = catalog.find((x) => x.id === id)!;
      const needs = requirements
        .filter((r) => r.productId === id && counts.has(r.serviceType))
        .map((r) => ({ serviceType: r.serviceType, appointments: counts.get(r.serviceType)!.appointments, perAppointment: dec(r.quantity).toString() }));
      const required = sum(needs.map((n) => dec(n.perAppointment).times(n.appointments)));
      const available = balances.get(id) ?? ZERO;
      const shortage = Decimal.max(required.minus(available), ZERO);
      const surplus = Decimal.max(available.minus(required), ZERO);
      return {
        productCode: p.code,
        productName: p.shortName,
        baseUnit: p.baseUnit,
        required: required.toString(),
        available: available.toString(),
        shortage: shortage.toString(),
        surplus: surplus.toString(),
        leadDays: p.leadDays,
        supplierName: p.supplierName,
        packUnit: p.packUnit,
        packQuantity: p.packQuantity,
        needs,
        sortOrder: p.sortOrder,
      };
    })
    // Tightest first: shortages, then the smallest cover (recorded ÷ needed), then catalogue order.
    .sort((a, b) => {
      const cover = (l: { available: string; required: string }) => (Number(l.required) > 0 ? Number(l.available) / Number(l.required) : Infinity);
      return cover(a) - cover(b) || a.sortOrder - b.sortOrder;
    })
    .map((line) => {
      const { sortOrder, ...rest } = line;
      void sortOrder;
      return rest;
    });

  const short = lines.filter((l) => dec(l.shortage).gt(0));
  const totalAppointments = services.reduce((n, x) => n + x.appointments, 0);
  const status: ReadinessStatus =
    totalAppointments === 0 ? "NOTHING_PLANNED" : short.length > 0 ? "AT_RISK" : missingEstimates.length > 0 ? "NEEDS_CHECKING" : "COVERED";

  const planText = services.map((x) => `${plural(x.appointments, `${x.serviceType.toLowerCase()} appointment`)}`).join(" and ");
  const prefix = extra ? "If you add " + plural(extra.count, "more appointment") + ": " : "";

  let headline: string;
  let summary: string;
  const actions: string[] = [];
  if (status === "NOTHING_PLANNED") {
    headline = "Nothing is planned for tomorrow";
    summary = "There are no booked services for tomorrow yet.";
  } else if (status === "AT_RISK") {
    headline = extra ? `${prefix}you may run short` : "Tomorrow's services may be affected";
    const first = short[0];
    summary =
      `Your ${planText} ${totalAppointments === 1 ? "is" : "are"} expected to need ${amountOf(first.required, first.baseUnit, first.productName)}. ` +
      `You have ${qty(first.available, first.baseUnit)} recorded. That's about ${qty(first.shortage, first.baseUnit)} short.` +
      (short.length > 1 ? ` ${short.slice(1).map((l) => `${l.productName} is about ${qty(l.shortage, l.baseUnit)} short`).join(". ")}.` : "");
    actions.push(`Check how much ${first.productName.toLowerCase()} is actually on the shelf.`);
    if (first.leadDays !== null && first.leadDays >= 1) {
      actions.push(
        `Your usual supplier${first.supplierName ? `, ${first.supplierName},` : ""} takes about ${plural(first.leadDays, "day")}, so a normal order may not arrive in time. Check whether you can get the missing amount from approved supplies before tomorrow.`,
      );
    } else {
      actions.push(`Check whether you can get the missing amount before tomorrow.`);
    }
    actions.push("If you can't, review the affected appointments with your team.");
  } else if (status === "NEEDS_CHECKING") {
    headline = "We need to check a few details before confirming tomorrow's stock";
    summary = `There are no material estimates for ${missingEstimates.join(" and ")}, so we can't tell yet whether stock covers ${missingEstimates.length === 1 ? "it" : "them"}.`;
    actions.push(`Add what one ${missingEstimates[0].toLowerCase()} appointment usually uses.`);
  } else {
    headline = extra ? `${prefix}your recorded stock still appears to cover it` : "Your recorded stock appears to cover what tomorrow's services are estimated to need";
    summary = `Your ${planText} ${totalAppointments === 1 ? "is" : "are"} expected to need ${lines.map((l) => amountOf(l.required, l.baseUnit, l.productName)).join(", ")}. Recorded stock covers all of it. Only products with an estimate are checked.`;
  }

  const calculation: string[] = [];
  for (const l of lines) {
    const parts = l.needs.map((n) => `${n.appointments} × ${qty(n.perAppointment, l.baseUnit)}`).join(" + ");
    calculation.push(
      `${l.productName}: ${parts} = ${qty(l.required, l.baseUnit)} needed. Recorded stock ${qty(l.available, l.baseUnit)}. ` +
        (dec(l.shortage).gt(0) ? `About ${qty(l.shortage, l.baseUnit)} short.` : `${qty(l.surplus, l.baseUnit)} to spare.`),
    );
  }
  calculation.push("Amounts per appointment are the salon's planning estimates, not exact measurements. Stock is what your entries show, not a physical count.");
  if (extra) calculation.push(`This includes ${plural(extra.count, "hypothetical appointment")}. Nothing has been booked or saved.`);

  if (alreadyRecorded.length) {
    const refs = alreadyRecorded.map((r) => `service ${r}`);
    const who = refs.length === 1 ? refs[0] : `${refs.slice(0, -1).join(", ")} and ${refs[refs.length - 1]}`;
    const note = `${who[0].toUpperCase()}${who.slice(1)} already ${refs.length === 1 ? "has its" : "have their"} use recorded, so ${refs.length === 1 ? "it isn't" : "they aren't"} counted again.`;
    summary = `${summary} ${note}`.trim();
  }

  return {
    date: businessDateKey(from),
    status,
    hypothetical: extra,
    services,
    alreadyRecorded,
    bookings: booked.map((b) => ({ reference: b.reference, serviceType: b.serviceType ?? "Service", scheduledAt: b.scheduledAt!.toISOString() })),
    lines,
    missingEstimates,
    headline,
    summary,
    actions,
    calculation,
  };
}
