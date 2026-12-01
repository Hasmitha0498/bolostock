import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Db, DbLike } from "@/lib/db/client";
import { Decimal, ZERO, money, sum } from "@/lib/decimal";
import { formatNumber, formatTime, unitLabel } from "@/lib/format";
import {
  getBalances,
  getServiceCost,
  getTransactionValue,
  loadCatalog,
  loadEmployees,
  loadOriginalLines,
  loadServices,
  lockProducts,
  type CatalogProduct,
  type OriginalLine,
  type ServiceRow,
} from "./catalog";
import {
  draftInputSchema,
  type CorrectionCandidate,
  type CorrectionPreview,
  type DraftInput,
  type DraftIssue,
  type DraftLinePreview,
  type ProductOption,
  type ValidatedDraft,
} from "./types";
import { conversionFactor, implicitUnit, normalizeUnit } from "./units";
import { typicalUsePerEntry } from "@/lib/analytics/facts";
import { businessDayStart } from "@/lib/time";

/** Usage checks compare an amount with this product's typical use per entry over this many days. */
export const TYPICAL_USE_DAYS = 30;
/** At least this many past entries are needed before we call an amount unusual. */
export const TYPICAL_USE_MIN_ENTRIES = 3;
/** An amount this many times above or below the typical amount is flagged for a second look. */
export const UNUSUAL_RATIO = 3;
/** How many earlier uses of a service the repeat-entry warning lists by name. */
const MAX_EARLIER_USE_SHOWN = 3;

export const DRAFT_TTL_MINUTES = 30;
const MAX_QUANTITY = new Decimal(10_000_000);

/** Everything the commit step needs to write, resolved to this session's own record IDs. */
export type WritePlan = {
  actorId: string | null;
  serviceId: string | null;
  correctsTransactionId: string | null;
  lines: Array<{
    productId: string;
    enteredQuantity: string;
    enteredUnit: string;
    baseQuantity: Decimal;
    direction: 1 | -1;
    unitCost: string | null;
    wasteReason: string | null;
    correctsLineId: string | null;
  }>;
};

export type ValidationOutcome = {
  preview: Omit<ValidatedDraft, "draftId" | "expiresAt">;
  write: WritePlan;
};

/* ------------------------------------------------------------------ helpers */

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9.\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeServiceReference(value: string): string {
  return value
    .toLowerCase()
    .replace(/service|number|no\.|#|ref(erence)?/g, " ")
    .replace(/[^a-z0-9-]+/g, "")
    .trim();
}

function option(p: CatalogProduct): ProductOption {
  return { code: p.code, name: p.name, shortName: p.shortName, baseUnit: p.baseUnit };
}

type ProductResolution = { product: CatalogProduct | null; candidates: CatalogProduct[]; issue: Omit<DraftIssue, "lineIndex"> | null };

/** Resolves a spoken or selected product against this session's catalogue. Never guesses between similar names. */
export function resolveProduct(
  catalog: CatalogProduct[],
  input: { productId?: string | null; spokenProduct?: string | null; alternatives?: string[] },
): ProductResolution {
  const spokenLabel = input.spokenProduct?.trim() || null;
  if (input.productId) {
    const p = catalog.find((x) => x.code === input.productId);
    if (!p) {
      return {
        product: null,
        candidates: [],
        issue: { code: "PRODUCT_NOT_FOUND", severity: "error", field: "product", message: "We couldn't find that product in your stock list. Please choose it from the list." },
      };
    }
    if (!p.active) {
      return {
        product: null,
        candidates: [],
        issue: { code: "PRODUCT_INACTIVE", severity: "error", field: "product", message: `${p.shortName} is no longer tracked.` },
      };
    }
    return { product: p, candidates: [], issue: null };
  }

  const alternatives = (input.alternatives ?? [])
    .map((code) => catalog.find((x) => x.code === code && x.active))
    .filter((x): x is CatalogProduct => Boolean(x));
  if (alternatives.length > 0) {
    return {
      product: null,
      candidates: alternatives,
      issue: {
        code: "PRODUCT_AMBIGUOUS",
        severity: "error",
        field: "product",
        message: `We heard "${spokenLabel ?? "a product"}". Which product did you mean?`,
      },
    };
  }

  if (!spokenLabel) {
    return { product: null, candidates: [], issue: { code: "PRODUCT_MISSING", severity: "error", field: "product", message: "Which product was it?" } };
  }

  const spoken = normalizeName(spokenLabel);
  const namesOf = (p: CatalogProduct) => [p.name, p.shortName, ...p.aliases].map(normalizeName);
  const active = catalog.filter((p) => p.active);
  const exact = active.filter((p) => namesOf(p).includes(spoken));
  if (exact.length === 1) return { product: exact[0], candidates: [], issue: null };
  if (exact.length > 1) {
    return {
      product: null,
      candidates: exact,
      issue: { code: "PRODUCT_AMBIGUOUS", severity: "error", field: "product", message: `"${spokenLabel}" matches more than one product. Which one did you mean?` },
    };
  }

  const tokens = spoken.split(" ").filter((t) => t.length >= 3);
  const partial = active.filter((p) =>
    namesOf(p).some((n) => n.includes(spoken) || spoken.includes(n) || tokens.some((t) => n.split(" ").includes(t))),
  );
  if (partial.length > 0) {
    return {
      product: null,
      candidates: partial.slice(0, 5),
      issue: {
        code: "PRODUCT_UNCONFIRMED",
        severity: "error",
        field: "product",
        message: `We heard "${spokenLabel}". Please choose the right product.`,
      },
    };
  }
  return {
    product: null,
    candidates: [],
    issue: { code: "PRODUCT_NOT_FOUND", severity: "error", field: "product", message: `We couldn't find "${spokenLabel}" in your stock list.` },
  };
}

type ParsedQuantity = { value: Decimal | null; issue: Omit<DraftIssue, "lineIndex"> | null };

export function parseQuantity(raw: number | string | null | undefined, opts: { allowZero?: boolean } = {}): ParsedQuantity {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) {
    return { value: null, issue: { code: "QUANTITY_MISSING", severity: "error", field: "quantity", message: "How much was it?" } };
  }
  const text = typeof raw === "number" ? String(raw) : raw.trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    return { value: null, issue: { code: "QUANTITY_INVALID", severity: "error", field: "quantity", message: "Please enter the amount as a number." } };
  }
  const value = new Decimal(text);
  if (value.isNegative() || (!opts.allowZero && value.isZero())) {
    return {
      value: null,
      issue: { code: "QUANTITY_NOT_POSITIVE", severity: "error", field: "quantity", message: "The amount must be more than zero." },
    };
  }
  if (value.gt(MAX_QUANTITY)) {
    return { value: null, issue: { code: "QUANTITY_TOO_LARGE", severity: "error", field: "quantity", message: "That amount looks too large. Please check it." } };
  }
  return { value, issue: null };
}

type ConvertedQuantity = {
  unit: string | null;
  base: Decimal | null;
  conversionText: string | null;
  issues: Array<Omit<DraftIssue, "lineIndex">>;
};

export function convertToBase(p: CatalogProduct, quantity: Decimal | null, rawUnit: string | null | undefined): ConvertedQuantity {
  const issues: Array<Omit<DraftIssue, "lineIndex">> = [];
  let unit = normalizeUnit(rawUnit);
  if (rawUnit && rawUnit.trim() && !unit) {
    issues.push({
      code: "UNIT_UNSUPPORTED",
      severity: "error",
      field: "unit",
      message: `We don't know the unit "${rawUnit}". ${p.shortName} can be recorded in ${p.units.map((u) => unitLabel(u)).join(" or ")}.`,
    });
    return { unit: null, base: null, conversionText: null, issues };
  }
  if (!unit) {
    unit = implicitUnit(p);
    if (!unit) {
      issues.push({
        code: "UNIT_MISSING",
        severity: "error",
        field: "unit",
        message: `Which unit? ${p.shortName} can be recorded in ${p.units.map((u) => unitLabel(u)).join(" or ")}.`,
      });
      return { unit: null, base: null, conversionText: null, issues };
    }
  }
  const factor = conversionFactor(p, unit);
  if (!factor) {
    issues.push({
      code: "UNIT_UNSUPPORTED",
      severity: "error",
      field: "unit",
      message: `${p.shortName} is measured in ${p.units.map((u) => unitLabel(u)).join(" or ")}, not ${unitLabel(unit)}.`,
    });
    return { unit, base: null, conversionText: null, issues };
  }
  if (!quantity) return { unit, base: null, conversionText: null, issues };
  const base = quantity.times(factor);
  if (base.decimalPlaces() > 3) {
    issues.push({ code: "QUANTITY_TOO_PRECISE", severity: "error", field: "quantity", message: "Please round the amount to at most 3 decimal places." });
    return { unit, base: null, conversionText: null, issues };
  }
  if (p.wholeUnitsOnly && !base.isInteger()) {
    issues.push({
      code: "QUANTITY_NOT_WHOLE",
      severity: "error",
      field: "quantity",
      message: `${p.shortName} is counted in whole ${unitLabel(p.baseUnit)}.`,
    });
    return { unit, base: null, conversionText: null, issues };
  }
  const conversionText =
    unit === p.baseUnit
      ? null
      : `${formatNumber(quantity.toString())} ${unitLabel(unit, quantity.toString())} × ${formatNumber(factor.toString())} ${unitLabel(p.baseUnit)} = ${formatNumber(base.toString())} ${unitLabel(p.baseUnit, base.toString())}`;
  return { unit, base, conversionText, issues };
}

function qtyText(value: Decimal, unit: string): string {
  return `${formatNumber(value.toString())} ${unitLabel(unit, value.toString())}`;
}

/* --------------------------------------------------------------- validation */

/**
 * Validates a proposed stock entry and calculates its preview. Never writes.
 * With `lock: true` (inside the commit transaction) the affected product rows
 * are locked first, so the stock check uses the latest committed balances.
 */
export async function validateInput(
  db: DbLike,
  sessionId: string,
  rawInput: DraftInput,
  opts: { lock?: boolean } = {},
): Promise<ValidationOutcome> {
  const input = draftInputSchema.parse(rawInput);
  // Sequential on purpose: inside a transaction all queries share one connection.
  const catalog = await loadCatalog(db, sessionId);
  const employees = await loadEmployees(db, sessionId);
  const services = await loadServices(db, sessionId);
  const issues: DraftIssue[] = [];

  for (const vi of input.voiceIssues ?? []) {
    issues.push({ code: `VOICE_${vi.code}`, severity: "warning", field: vi.field, message: vi.message });
  }

  // Person
  let actor: (typeof employees)[number] | null = null;
  if (input.actorId) {
    actor = employees.find((e) => e.code === input.actorId) ?? null;
    if (!actor) issues.push({ code: "EMPLOYEE_UNKNOWN", severity: "error", field: "actor", message: "We couldn't find that team member. Please choose from the list." });
  } else if (input.actorName?.trim()) {
    const name = input.actorName.trim().toLowerCase();
    actor = employees.find((e) => e.name.toLowerCase() === name) ?? null;
    if (!actor) {
      issues.push({
        code: "EMPLOYEE_UNKNOWN",
        severity: "error",
        field: "actor",
        message: `We couldn't find a team member called "${input.actorName.trim()}". Please choose from the list or leave it empty.`,
      });
    }
  }

  // Service
  let service: ServiceRow | null = null;
  const serviceRef = input.intent === "CORRECT" ? null : input.serviceReference?.trim() || null;
  if (serviceRef) {
    const wanted = normalizeServiceReference(serviceRef);
    service = services.find((x) => normalizeServiceReference(x.reference) === wanted) ?? null;
    if (!service) {
      issues.push({
        code: "SERVICE_UNKNOWN",
        severity: "error",
        field: "service",
        message: `We couldn't find service ${serviceRef}. Please choose a service from the list or leave it empty.`,
      });
    }
  }
  if (service && !actor && service.employeeId && !issues.some((i) => i.code === "EMPLOYEE_UNKNOWN")) {
    actor = employees.find((e) => e.id === service!.employeeId) ?? null;
  }
  if (service && actor && service.employeeId && service.employeeId !== actor.id) {
    issues.push({
      code: "SERVICE_PERSON_MISMATCH",
      severity: "warning",
      field: "service",
      message: `Service ${service.reference} is booked with ${service.employeeName}. Please check the name.`,
    });
  }

  const write: WritePlan = { actorId: actor?.id ?? null, serviceId: service?.id ?? null, correctsTransactionId: null, lines: [] };
  const lines: DraftLinePreview[] = [];
  let correction: CorrectionPreview | null = null;
  let totalCost: Decimal | null = null;
  let serviceCostBefore: Decimal | null = null;
  let serviceCostAfter: Decimal | null = null;
  let wasteReason: string | null = null;

  if (input.intent === "CORRECT") {
    const outcome = await validateCorrection(db, sessionId, input, catalog, services, issues, opts);
    correction = outcome.preview;
    if (outcome.line) {
      write.lines.push(outcome.line);
      write.correctsTransactionId = outcome.targetTransactionId;
      write.serviceId = outcome.serviceId;
      write.actorId = actor?.id ?? null;
    }
    lines.push(...outcome.previewLines);
    totalCost = outcome.costChange;
  } else {
    const direction: 1 | -1 = input.intent === "RECEIVE" ? 1 : -1;
    if (input.intent === "WASTE") {
      wasteReason = input.wasteReason?.trim() || null;
      if (!wasteReason) {
        issues.push({ code: "WASTE_REASON_MISSING", severity: "error", field: "wasteReason", message: "Why was it thrown away? For example: spilled, expired or mixed too much." });
      }
    }
    if (input.lines.length === 0) {
      issues.push({ code: "LINES_MISSING", severity: "error", field: "lines", message: "Tell us which product and how much." });
    }

    type Pending = { preview: DraftLinePreview; product: CatalogProduct | null; base: Decimal | null; unit: string | null; qty: Decimal | null };
    const pending: Pending[] = input.lines.map((line, index) => {
      const res = resolveProduct(catalog, line);
      if (res.issue) issues.push({ ...res.issue, lineIndex: index });
      const q = parseQuantity(line.quantity);
      if (q.issue) issues.push({ ...q.issue, lineIndex: index });
      let base: Decimal | null = null;
      let unit: string | null = normalizeUnit(line.unit);
      let conversionText: string | null = null;
      if (res.product) {
        const conv = convertToBase(res.product, q.value, line.unit);
        for (const i of conv.issues) issues.push({ ...i, lineIndex: index });
        base = conv.base;
        unit = conv.unit;
        conversionText = conv.conversionText;
      }
      const p = res.product;
      const unitCost = p?.unitCost ?? null;
      if (p && unitCost === null) {
        issues.push({ code: "COST_MISSING", severity: "warning", lineIndex: index, field: "product", message: `${p.shortName} has no unit cost yet, so its cost can't be included.` });
      }
      return {
        product: p,
        base,
        unit,
        qty: q.value,
        preview: {
          index,
          spokenProduct: line.spokenProduct ?? null,
          product: p ? { ...option(p), units: p.units, packUnit: p.packUnit, packQuantity: p.packQuantity } : null,
          candidates: res.candidates.map(option),
          enteredQuantity: q.value?.toString() ?? (line.quantity === null || line.quantity === undefined ? null : String(line.quantity)),
          enteredUnit: unit ?? line.unit ?? null,
          baseQuantity: base?.toString() ?? null,
          conversionText,
          direction,
          unitCost,
          lineCost: base && unitCost !== null ? money(base.times(unitCost)).toString() : null,
          stockBefore: null,
          stockAfter: null,
          wasteReason,
          correctsLineId: null,
        },
      };
    });

    const productIds = [...new Set(pending.filter((x) => x.product).map((x) => x.product!.id))];
    if (opts.lock) await lockProducts(db, sessionId, productIds);
    const balances = await getBalances(db, sessionId, productIds);

    for (const id of productIds) {
      const group = pending.filter((x) => x.product?.id === id);
      const p = group[0].product!;
      const before = balances.get(id) ?? ZERO;
      const movement = sum(group.map((x) => x.base ?? ZERO)).times(direction);
      const after = before.plus(movement);
      for (const x of group) {
        x.preview.stockBefore = before.toString();
        x.preview.stockAfter = group.every((g) => g.base) ? after.toString() : null;
      }
      if (group.length > 1) {
        issues.push({ code: "DUPLICATE_PRODUCT", severity: "warning", lineIndex: group[1].preview.index, field: "product", message: `${p.shortName} appears more than once. Both amounts will be saved.` });
      }
      if (direction === -1 && group.every((g) => g.base) && after.isNegative()) {
        for (const x of group) {
          issues.push({
            code: "INSUFFICIENT_STOCK",
            severity: "error",
            lineIndex: x.preview.index,
            field: "quantity",
            message: `Only ${qtyText(before, p.baseUnit)} of ${p.shortName} is recorded. This entry would take out ${qtyText(movement.abs(), p.baseUnit)}. Please check the amount, or record the delivery first if more has arrived.`,
          });
        }
      }
    }

    for (const x of pending) {
      lines.push(x.preview);
      if (x.product && x.base && x.qty && x.unit) {
        write.lines.push({
          productId: x.product.id,
          enteredQuantity: x.qty.toString(),
          enteredUnit: x.unit,
          baseQuantity: x.base,
          direction,
          unitCost: x.product.unitCost,
          wasteReason,
          correctsLineId: null,
        });
      }
    }

    // Voice can mishear numbers (14 and 40 sound alike). Compare each usage amount with what this
    // product normally uses per entry, and ask for a second look when it is far off. Never blocks saving.
    if (input.intent === "CONSUME") {
      const now = new Date();
      const typical = await typicalUsePerEntry(db, sessionId, productIds, businessDayStart(now, -TYPICAL_USE_DAYS), now);
      for (const x of pending) {
        if (!x.product || !x.base) continue;
        const t = typical.get(x.product.id);
        if (!t || t.count < TYPICAL_USE_MIN_ENTRIES || t.median.lte(0)) continue;
        const ratio = x.base.div(t.median);
        if (ratio.lt(UNUSUAL_RATIO) && ratio.gt(new Decimal(1).div(UNUSUAL_RATIO))) continue;
        const usual = qtyText(t.median.toDecimalPlaces(1), x.product.baseUnit);
        const entered = qtyText(x.base, x.product.baseUnit);
        const times = ratio.gte(1) ? ratio.toDecimalPlaces(0).toString() : new Decimal(1).div(ratio).toDecimalPlaces(0).toString();
        issues.push({
          code: "AMOUNT_UNUSUAL",
          severity: "warning",
          lineIndex: x.preview.index,
          field: "quantity",
          message: `That's about ${times}× ${ratio.gte(1) ? "more" : "less"} than usual. ${x.product.shortName} usually takes around ${usual} each time. Is ${entered} right?`,
        });
      }
    }

    const priced = pending.filter((x) => x.base && x.product?.unitCost !== null && x.product?.unitCost !== undefined);
    totalCost = pending.length && priced.length === pending.length ? money(sum(priced.map((x) => x.base!.times(x.product!.unitCost!)))) : null;

    if (input.intent === "CONSUME") {
      if (service) {
        serviceCostBefore = await getServiceCost(db, sessionId, service.id);
        serviceCostAfter = totalCost ? money(serviceCostBefore.plus(totalCost)) : null;
        // Saying the same use twice (or a retry after a slow save) would double the service cost.
        // Point out use already saved for this service. Never blocks saving.
        const earlier = await loadOriginalLines(db, sessionId, { serviceId: service.id });
        const used = earlier.filter((l) => l.transactionType === "CONSUME" && l.effectiveQuantity.gt(0));
        if (used.length) {
          const names = new Map(catalog.map((p) => [p.id, p]));
          const shown = used.slice(0, MAX_EARLIER_USE_SHOWN).map((l) => {
            const p = names.get(l.productId);
            const what = p ? `${qtyText(l.effectiveQuantity, p.baseUnit)} ${p.shortName}` : formatNumber(l.effectiveQuantity.toString());
            return `${what} at ${formatTime(l.confirmedAt)}`;
          });
          const more = used.length > MAX_EARLIER_USE_SHOWN ? `, and ${used.length - MAX_EARLIER_USE_SHOWN} more` : "";
          issues.push({
            code: "SERVICE_ALREADY_USED",
            severity: "warning",
            field: "service",
            message: `Service ${service.reference} already has recorded use (${shown.join(", ")}${more}). Check this isn't a repeat before saving.`,
          });
        }
      } else if (!serviceRef) {
        issues.push({ code: "NO_SERVICE", severity: "warning", field: "service", message: "No service is linked, so this cost will not be added to a service." });
      }
    }
  }

  const hasErrors = issues.some((i) => i.severity === "error");
  return {
    preview: {
      status: hasErrors ? "NEEDS_CLARIFICATION" : "READY",
      intent: input.intent,
      source: input.source,
      edited: Boolean(input.edited),
      transcript: input.transcript ?? null,
      actor: actor ? { code: actor.code, name: actor.name } : null,
      service:
        service && input.intent !== "CORRECT"
          ? {
              reference: service.reference,
              employeeName: service.employeeName,
              currentCost: (serviceCostBefore ?? ZERO).toString(),
              costAfter: (serviceCostAfter ?? serviceCostBefore ?? ZERO).toString(),
            }
          : null,
      wasteReason,
      lines,
      correction,
      totalCost: totalCost?.toString() ?? null,
      issues,
      options: {
        employees: employees.map((e) => ({ code: e.code, name: e.name })),
        services: services.map((x) => ({ reference: x.reference, employeeName: x.employeeName })),
        products: catalog.filter((p) => p.active).map((p) => ({ ...option(p), units: p.units })),
      },
    },
    write,
  };
}

/* --------------------------------------------------------------- correction */

type CorrectionOutcome = {
  preview: CorrectionPreview;
  previewLines: DraftLinePreview[];
  line: WritePlan["lines"][number] | null;
  targetTransactionId: string | null;
  serviceId: string | null;
  costChange: Decimal | null;
};

async function validateCorrection(
  db: DbLike,
  sessionId: string,
  input: DraftInput,
  catalog: CatalogProduct[],
  services: ServiceRow[],
  issues: DraftIssue[],
  opts: { lock?: boolean },
): Promise<CorrectionOutcome> {
  const c = input.correction ?? {};
  const fallbackLine = input.lines[0];
  const preview: CorrectionPreview = {
    targetTransactionId: null,
    targetType: null,
    targetSummary: null,
    targetConfirmedAt: null,
    serviceReference: null,
    product: null,
    previousQuantity: null,
    newQuantity: null,
    difference: null,
    baseUnit: null,
    stockBefore: null,
    stockAfter: null,
    costBefore: null,
    costAfter: null,
    candidates: [],
  };
  const empty: CorrectionOutcome = { preview, previewLines: [], line: null, targetTransactionId: null, serviceId: null, costChange: null };

  // Product
  const res = resolveProduct(catalog, {
    productId: c.productId ?? fallbackLine?.productId,
    spokenProduct: c.spokenProduct ?? fallbackLine?.spokenProduct,
    alternatives: fallbackLine?.alternatives,
  });
  if (res.issue) issues.push(res.issue);
  const product = res.product;
  if (product) {
    preview.product = option(product);
    preview.baseUnit = product.baseUnit;
  }

  // Which entry is being corrected?
  let originals: OriginalLine[] = [];
  let service: ServiceRow | null = null;
  const reference = c.targetReference?.trim() || input.serviceReference?.trim() || null;
  if (c.targetTransactionId) {
    const [target] = await db
      .select({ id: s.inventoryTransactions.id, type: s.inventoryTransactions.type, serviceId: s.inventoryTransactions.serviceId })
      .from(s.inventoryTransactions)
      .where(and(eq(s.inventoryTransactions.id, c.targetTransactionId), eq(s.inventoryTransactions.sessionId, sessionId)))
      .limit(1);
    if (!target) {
      issues.push({ code: "CORRECTION_TARGET_NOT_FOUND", severity: "error", field: "target", message: "We couldn't find the entry you want to correct." });
      return empty;
    }
    if (!["CONSUME", "RECEIVE", "WASTE"].includes(target.type)) {
      issues.push({
        code: "CORRECTION_NOT_ALLOWED",
        severity: "error",
        field: "target",
        message: target.type === "CORRECT" ? "This is already a correction. Please correct the original entry instead." : "Opening stock can't be corrected here.",
      });
      return empty;
    }
    const [undone] = await db
      .select({ id: s.inventoryTransactions.id })
      .from(s.inventoryTransactions)
      .where(eq(s.inventoryTransactions.reversesTransactionId, target.id))
      .limit(1);
    if (undone) {
      issues.push({ code: "CORRECTION_NOT_ALLOWED", severity: "error", field: "target", message: "This entry was undone, so it can't be corrected." });
      return empty;
    }
    service = services.find((x) => x.id === target.serviceId) ?? null;
    originals = await loadOriginalLines(db, sessionId, { transactionIds: [target.id], productId: product?.id });
  } else if (reference) {
    const wanted = normalizeServiceReference(reference);
    service = services.find((x) => normalizeServiceReference(x.reference) === wanted) ?? null;
    if (!service) {
      issues.push({ code: "SERVICE_UNKNOWN", severity: "error", field: "target", message: `We couldn't find service ${reference}.` });
      return empty;
    }
    originals = await loadOriginalLines(db, sessionId, { serviceId: service.id, productId: product?.id });
  } else {
    issues.push({ code: "CORRECTION_TARGET_MISSING", severity: "error", field: "target", message: "Which entry should we correct? Tell us the service number or open the entry from Activity." });
    return empty;
  }
  preview.serviceReference = service?.reference ?? null;
  if (!product) return empty;

  const unitFor = (line: OriginalLine) => catalog.find((p) => p.id === line.productId)?.baseUnit ?? "";
  const describe = (line: OriginalLine): CorrectionCandidate => ({
    transactionId: line.transactionId,
    lineId: line.lineId,
    summary: `${line.transactionType === "CONSUME" ? "Used" : line.transactionType === "RECEIVE" ? "Received" : "Wasted"} ${qtyText(line.effectiveQuantity, unitFor(line))} of ${product.shortName}`,
    confirmedAt: line.confirmedAt.toISOString(),
    currentQuantity: line.effectiveQuantity.toString(),
    baseUnit: unitFor(line),
  });

  if (originals.length === 0) {
    issues.push({
      code: "CORRECTION_TARGET_NOT_FOUND",
      severity: "error",
      field: "target",
      message: service
        ? `We couldn't find ${product.shortName} recorded for service ${service.reference}.`
        : `${product.shortName} is not part of this entry.`,
    });
    return empty;
  }

  // Old quantity, if spoken, must match what is recorded now.
  let candidates = originals;
  const oldQ = c.oldQuantity !== null && c.oldQuantity !== undefined && String(c.oldQuantity).trim() !== "" ? parseQuantity(c.oldQuantity, { allowZero: true }) : null;
  if (oldQ?.issue) issues.push({ ...oldQ.issue, field: "oldQuantity" });
  if (oldQ?.value) {
    const conv = convertToBase(product, oldQ.value, c.unit ?? product.baseUnit);
    if (conv.base) {
      const matching = originals.filter((l) => l.effectiveQuantity.eq(conv.base!));
      if (matching.length === 0) {
        preview.candidates = originals.map(describe);
        issues.push({
          code: "CORRECTION_OLD_MISMATCH",
          severity: "error",
          field: "oldQuantity",
          message: `${service ? `Service ${service.reference}` : "This entry"} shows ${originals.map((l) => qtyText(l.effectiveQuantity, product.baseUnit)).join(" and ")} of ${product.shortName}, not ${qtyText(conv.base, product.baseUnit)}. Please choose the entry to correct.`,
        });
        return empty;
      }
      candidates = matching;
    }
  }
  if (candidates.length > 1) {
    preview.candidates = candidates.map(describe);
    issues.push({ code: "CORRECTION_TARGET_AMBIGUOUS", severity: "error", field: "target", message: "More than one entry matches. Please choose which one to correct." });
    return empty;
  }

  const original = candidates[0];
  const [targetTx] = await db
    .select({ id: s.inventoryTransactions.id, type: s.inventoryTransactions.type, confirmedAt: s.inventoryTransactions.confirmedAt, serviceId: s.inventoryTransactions.serviceId })
    .from(s.inventoryTransactions)
    .where(eq(s.inventoryTransactions.id, original.transactionId))
    .limit(1);
  service = services.find((x) => x.id === targetTx.serviceId) ?? service;
  preview.targetTransactionId = original.transactionId;
  preview.targetType = original.transactionType;
  preview.targetConfirmedAt = targetTx.confirmedAt.toISOString();
  preview.targetSummary = describe(original).summary;
  preview.serviceReference = service?.reference ?? null;
  preview.previousQuantity = original.effectiveQuantity.toString();

  const newQ = parseQuantity(c.newQuantity ?? fallbackLine?.quantity ?? null, { allowZero: true });
  if (newQ.issue) {
    issues.push({ ...newQ.issue, field: "newQuantity", message: newQ.issue.code === "QUANTITY_MISSING" ? "What should the new amount be?" : newQ.issue.message });
    return { ...empty, preview };
  }
  const conv = convertToBase(product, newQ.value, c.unit ?? fallbackLine?.unit ?? product.baseUnit);
  for (const i of conv.issues) issues.push({ ...i, field: "newQuantity" });
  if (!conv.base) return { ...empty, preview };

  const newBase = conv.base;
  const delta = newBase.minus(original.effectiveQuantity);
  preview.newQuantity = newBase.toString();
  preview.difference = delta.toString();
  if (delta.isZero()) {
    issues.push({ code: "CORRECTION_NO_CHANGE", severity: "error", field: "newQuantity", message: `${product.shortName} is already recorded as ${qtyText(newBase, product.baseUnit)}.` });
    return { ...empty, preview };
  }

  // Increasing a usage or waste takes more stock; decreasing it gives stock back. Receipts are the reverse.
  const direction: 1 | -1 = delta.gt(0) ? original.direction : ((original.direction * -1) as 1 | -1);
  const movement = delta.abs();
  if (opts.lock) await lockProducts(db, sessionId, [product.id]);
  const balance = (await getBalances(db, sessionId, [product.id])).get(product.id) ?? ZERO;
  const after = balance.plus(movement.times(direction));
  preview.stockBefore = balance.toString();
  preview.stockAfter = after.toString();
  if (after.isNegative()) {
    issues.push({
      code: "INSUFFICIENT_STOCK",
      severity: "error",
      field: "newQuantity",
      message: `Only ${qtyText(balance, product.baseUnit)} of ${product.shortName} is recorded, so this change is not possible.`,
    });
  }

  const unitCost = original.unitCost;
  const costChange = unitCost !== null ? money(delta.times(unitCost)) : null;
  if (service && original.transactionType === "CONSUME") {
    const before = await getServiceCost(db, sessionId, service.id);
    preview.costBefore = before.toString();
    preview.costAfter = costChange ? money(before.plus(costChange)).toString() : null;
  } else {
    const before = await getTransactionValue(db, sessionId, original.transactionId);
    preview.costBefore = before.toString();
    preview.costAfter = costChange ? money(before.plus(costChange)).toString() : null;
  }

  const enteredUnit = conv.unit ?? product.baseUnit;
  return {
    preview,
    previewLines: [
      {
        index: 0,
        spokenProduct: c.spokenProduct ?? fallbackLine?.spokenProduct ?? null,
        product: { ...option(product), units: product.units, packUnit: product.packUnit, packQuantity: product.packQuantity },
        candidates: [],
        enteredQuantity: newQ.value!.toString(),
        enteredUnit,
        baseQuantity: movement.toString(),
        conversionText: conv.conversionText,
        direction,
        unitCost,
        lineCost: unitCost !== null ? money(movement.times(unitCost)).toString() : null,
        stockBefore: balance.toString(),
        stockAfter: after.toString(),
        wasteReason: original.wasteReason,
        correctsLineId: original.lineId,
      },
    ],
    line: {
      productId: product.id,
      enteredQuantity: newQ.value!.toString(),
      enteredUnit,
      baseQuantity: movement,
      direction,
      unitCost,
      wasteReason: original.wasteReason,
      correctsLineId: original.lineId,
    },
    targetTransactionId: original.transactionId,
    serviceId: service?.id ?? targetTx.serviceId ?? null,
    costChange,
  };
}

/* ------------------------------------------------------------------- drafts */

/**
 * Step 1 of 2: validate a proposal and store it as a short-lived draft.
 * Stock is never changed here.
 */
export async function prepareDraft(db: Db, sessionId: string, rawInput: unknown, now = new Date()): Promise<ValidatedDraft> {
  const input = draftInputSchema.parse(rawInput);
  const { preview } = await validateInput(db, sessionId, input);
  const expiresAt = new Date(now.getTime() + DRAFT_TTL_MINUTES * 60_000);

  // Tidy up this session's stale drafts.
  await db
    .delete(s.demoDrafts)
    .where(and(eq(s.demoDrafts.sessionId, sessionId), lt(s.demoDrafts.expiresAt, new Date(now.getTime() - 24 * 3_600_000))));

  const draft: ValidatedDraft = { ...preview, draftId: randomUUID(), expiresAt: expiresAt.toISOString() };
  await db
    .insert(s.demoDrafts)
    .values({ id: draft.draftId, sessionId, proposal: { ...input, kind: "STOCK" }, validated: draft, status: preview.status, expiresAt, createdAt: now });
  return draft;
}

export function isDraftExpired(expiresAt: Date, now = new Date()): boolean {
  return expiresAt.getTime() < now.getTime();
}

export async function getDraft(db: Db, sessionId: string, draftId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) return null;
  const [row] = await db
    .select()
    .from(s.demoDrafts)
    .where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId)))
    .limit(1);
  return row ?? null;
}

export async function cancelDraft(db: Db, sessionId: string, draftId: string): Promise<boolean> {
  const result = await db
    .update(s.demoDrafts)
    .set({ status: "CANCELLED" })
    .where(and(eq(s.demoDrafts.id, draftId), eq(s.demoDrafts.sessionId, sessionId), ne(s.demoDrafts.status, "COMMITTED")))
    .returning({ id: s.demoDrafts.id });
  return result.length > 0;
}
