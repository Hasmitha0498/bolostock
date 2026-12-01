/**
 * BoloStock PostgreSQL schema (Drizzle ORM).
 *
 * Every mutable record is scoped to a demo session. Quantities and money use
 * NUMERIC columns (exact decimal), never floating point. Stock balances are
 * never stored: they are always derived from confirmed inventory lines.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** Base quantities: up to 3 decimal places (e.g. 12.5 ml). */
const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });
/** Unit costs in rupees per base unit, 4 decimal places (e.g. 0.9000). */
const unitCost = (name: string) => numeric(name, { precision: 12, scale: 4 });

export const transactionType = pgEnum("transaction_type", [
  "OPENING",
  "RECEIVE",
  "CONSUME",
  "WASTE",
  "CORRECT",
  // Future-ready types. Present in the schema, not offered in the MVP UI.
  "ISSUE",
  "RETURN",
  "TRANSFER",
  "COUNT",
  "ADJUST",
  /** Undo of one confirmed entry: mirrors each of its lines in the opposite direction. */
  "REVERSE",
]);

export const transactionSource = pgEnum("transaction_source", ["SAMPLE", "VOICE", "SIMULATOR", "MANUAL"]);

export const draftStatus = pgEnum("draft_status", ["READY", "NEEDS_CLARIFICATION", "COMMITTED", "CANCELLED"]);

export const planChangeKind = pgEnum("plan_change_kind", ["BOOK", "CANCEL", "RECIPE"]);

export const demoSessions = pgTable("demo_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  seedVersion: integer("seed_version").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  seededAt: ts("seeded_at").notNull().defaultNow(),
  lastActiveAt: ts("last_active_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
});

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    leadDays: integer("lead_days"),
  },
  (t) => [
    uniqueIndex("suppliers_session_code_uq").on(t.sessionId, t.code),
    check("suppliers_lead_days_ck", sql`${t.leadDays} IS NULL OR ${t.leadDays} >= 0`),
  ],
);

export const employees = pgTable(
  "employees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    role: text("role"),
  },
  (t) => [uniqueIndex("employees_session_code_uq").on(t.sessionId, t.code)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    /** Stable catalogue identifier shared with the voice contract, e.g. p_mocha53. */
    code: text("code").notNull(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    variant: text("variant"),
    category: text("category").notNull(),
    aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
    baseUnit: text("base_unit").notNull(),
    packUnit: text("pack_unit").notNull(),
    packQuantity: qty("pack_quantity").notNull(),
    wholeUnitsOnly: boolean("whole_units_only").notNull().default(false),
    unitCost: unitCost("unit_cost"),
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    leadDays: integer("lead_days"),
    minStock: qty("min_stock").notNull().default("0"),
    safetyStock: qty("safety_stock").notNull().default("0"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    uniqueIndex("products_session_code_uq").on(t.sessionId, t.code),
    check("products_pack_quantity_ck", sql`${t.packQuantity} > 0`),
    check("products_unit_cost_ck", sql`${t.unitCost} IS NULL OR ${t.unitCost} >= 0`),
  ],
);

export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    reference: text("reference").notNull(),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
    serviceType: text("service_type"),
    scheduledAt: ts("scheduled_at"),
    /** BOOKED appointments count towards planned work; CANCELLED ones don't. */
    status: text("status").notNull().default("BOOKED"),
  },
  (t) => [
    uniqueIndex("services_session_reference_uq").on(t.sessionId, t.reference),
    check("services_status_ck", sql`${t.status} IN ('BOOKED', 'CANCELLED')`),
    index("services_session_scheduled_idx").on(t.sessionId, t.scheduledAt),
  ],
);

/**
 * Salon-defined planning estimate: how much of a product one appointment of a
 * service type is expected to use, in the product's base unit. Not a measurement.
 */
export const serviceMaterialRequirements = pgTable(
  "service_material_requirements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    serviceType: text("service_type").notNull(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: qty("quantity").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("service_requirements_session_type_product_uq").on(t.sessionId, t.serviceType, t.productId),
    check("service_requirements_quantity_ck", sql`${t.quantity} > 0`),
  ],
);

export const inventoryTransactions = pgTable(
  "inventory_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    type: transactionType("type").notNull(),
    actorId: uuid("actor_id").references(() => employees.id, { onDelete: "set null" }),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
    source: transactionSource("source").notNull(),
    /** True when a person changed the proposed details on the review screen. */
    editedOnReview: boolean("edited_on_review").notNull().default(false),
    transcript: text("transcript"),
    note: text("note"),
    idempotencyKey: text("idempotency_key"),
    correctsTransactionId: uuid("corrects_transaction_id").references((): AnyPgColumn => inventoryTransactions.id, {
      onDelete: "no action",
    }),
    /** Set on a REVERSE entry. Unique, so an entry can be reversed only once. */
    reversesTransactionId: uuid("reverses_transaction_id").references((): AnyPgColumn => inventoryTransactions.id, {
      onDelete: "no action",
    }),
    draftId: uuid("draft_id"),
    confirmedAt: ts("confirmed_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("inventory_transactions_idempotency_uq").on(t.sessionId, t.idempotencyKey),
    uniqueIndex("inventory_transactions_reverses_uq").on(t.reversesTransactionId),
    index("inventory_transactions_session_confirmed_idx").on(t.sessionId, t.confirmedAt),
    index("inventory_transactions_corrects_idx").on(t.correctsTransactionId),
    index("inventory_transactions_service_idx").on(t.serviceId),
  ],
);

export const inventoryLines = pgTable(
  "inventory_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => inventoryTransactions.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "no action" }),
    enteredQuantity: qty("entered_quantity").notNull(),
    enteredUnit: text("entered_unit").notNull(),
    baseQuantity: qty("base_quantity").notNull(),
    /** +1 adds to stock, -1 removes from stock. */
    direction: smallint("direction").notNull(),
    unitCostSnapshot: unitCost("unit_cost_snapshot"),
    wasteReason: text("waste_reason"),
    correctsLineId: uuid("corrects_line_id").references((): AnyPgColumn => inventoryLines.id, {
      onDelete: "no action",
    }),
  },
  (t) => [
    index("inventory_lines_session_product_idx").on(t.sessionId, t.productId),
    index("inventory_lines_transaction_idx").on(t.transactionId),
    index("inventory_lines_corrects_idx").on(t.correctsLineId),
    check("inventory_lines_direction_ck", sql`${t.direction} IN (-1, 1)`),
    check("inventory_lines_base_quantity_ck", sql`${t.baseQuantity} > 0`),
    check("inventory_lines_entered_quantity_ck", sql`${t.enteredQuantity} >= 0`),
  ],
);

export const demoDrafts = pgTable(
  "demo_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    /** The proposed command exactly as received (voice, simulator or manual form). */
    proposal: jsonb("proposal").notNull(),
    /** The server-validated preview shown on the review screen. */
    validated: jsonb("validated").notNull(),
    status: draftStatus("status").notNull(),
    transactionId: uuid("transaction_id").references(() => inventoryTransactions.id, { onDelete: "set null" }),
    /** Stored commit outcome, so the success screen survives a refresh. */
    result: jsonb("result"),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("demo_drafts_session_idx").on(t.sessionId, t.createdAt)],
);

/**
 * Audit trail of plan changes (bookings, cancellations, recipe estimates), from
 * voice or the Plan screen. Before and after hold the changed values only.
 */
export const planChanges = pgTable(
  "plan_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    kind: planChangeKind("kind").notNull(),
    source: text("source").notNull(),
    transcript: text("transcript"),
    actorId: uuid("actor_id").references(() => employees.id, { onDelete: "set null" }),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
    serviceType: text("service_type"),
    before: jsonb("before"),
    after: jsonb("after"),
    draftId: uuid("draft_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("plan_changes_session_created_idx").on(t.sessionId, t.createdAt),
    check("plan_changes_source_ck", sql`${t.source} IN ('VOICE', 'SCREEN')`),
  ],
);

/** Optional (P0.5). Present so "Stock doesn't match" can only come from a real count. */
export const physicalCounts = pgTable(
  "physical_counts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => demoSessions.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    countedQuantity: qty("counted_quantity").notNull(),
    countedAt: ts("counted_at").notNull(),
    adjustmentTransactionId: uuid("adjustment_transaction_id").references(() => inventoryTransactions.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("physical_counts_session_product_idx").on(t.sessionId, t.productId),
    check("physical_counts_quantity_ck", sql`${t.countedQuantity} >= 0`),
  ],
);

export type TransactionType = (typeof transactionType.enumValues)[number];
export type TransactionSource = (typeof transactionSource.enumValues)[number];
export type DraftStatus = (typeof draftStatus.enumValues)[number];
export type PlanChangeKind = (typeof planChangeKind.enumValues)[number];
