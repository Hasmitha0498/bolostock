CREATE TYPE "public"."draft_status" AS ENUM('READY', 'NEEDS_CLARIFICATION', 'COMMITTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."transaction_source" AS ENUM('SAMPLE', 'VOICE', 'SIMULATOR', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('OPENING', 'RECEIVE', 'CONSUME', 'WASTE', 'CORRECT', 'ISSUE', 'RETURN', 'TRANSFER', 'COUNT', 'ADJUST');--> statement-breakpoint
CREATE TABLE "demo_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"proposal" jsonb NOT NULL,
	"validated" jsonb NOT NULL,
	"status" "draft_status" NOT NULL,
	"transaction_id" uuid,
	"result" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"seed_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seeded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "demo_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"role" text
);
--> statement-breakpoint
CREATE TABLE "inventory_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"entered_quantity" numeric(14, 3) NOT NULL,
	"entered_unit" text NOT NULL,
	"base_quantity" numeric(14, 3) NOT NULL,
	"direction" smallint NOT NULL,
	"unit_cost_snapshot" numeric(12, 4),
	"waste_reason" text,
	"corrects_line_id" uuid,
	CONSTRAINT "inventory_lines_direction_ck" CHECK ("inventory_lines"."direction" IN (-1, 1)),
	CONSTRAINT "inventory_lines_base_quantity_ck" CHECK ("inventory_lines"."base_quantity" > 0),
	CONSTRAINT "inventory_lines_entered_quantity_ck" CHECK ("inventory_lines"."entered_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"actor_id" uuid,
	"service_id" uuid,
	"source" "transaction_source" NOT NULL,
	"edited_on_review" boolean DEFAULT false NOT NULL,
	"transcript" text,
	"note" text,
	"idempotency_key" text,
	"corrects_transaction_id" uuid,
	"draft_id" uuid,
	"confirmed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "physical_counts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"counted_quantity" numeric(14, 3) NOT NULL,
	"counted_at" timestamp with time zone NOT NULL,
	"adjustment_transaction_id" uuid,
	CONSTRAINT "physical_counts_quantity_ck" CHECK ("physical_counts"."counted_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"variant" text,
	"category" text NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"base_unit" text NOT NULL,
	"pack_unit" text NOT NULL,
	"pack_quantity" numeric(14, 3) NOT NULL,
	"whole_units_only" boolean DEFAULT false NOT NULL,
	"unit_cost" numeric(12, 4),
	"supplier_id" uuid,
	"lead_days" integer,
	"min_stock" numeric(14, 3) DEFAULT '0' NOT NULL,
	"safety_stock" numeric(14, 3) DEFAULT '0' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "products_pack_quantity_ck" CHECK ("products"."pack_quantity" > 0),
	CONSTRAINT "products_unit_cost_ck" CHECK ("products"."unit_cost" IS NULL OR "products"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"employee_id" uuid,
	"service_type" text,
	"scheduled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"lead_days" integer,
	CONSTRAINT "suppliers_lead_days_ck" CHECK ("suppliers"."lead_days" IS NULL OR "suppliers"."lead_days" >= 0)
);
--> statement-breakpoint
ALTER TABLE "demo_drafts" ADD CONSTRAINT "demo_drafts_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_drafts" ADD CONSTRAINT "demo_drafts_transaction_id_inventory_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."inventory_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_lines" ADD CONSTRAINT "inventory_lines_transaction_id_inventory_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."inventory_transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_lines" ADD CONSTRAINT "inventory_lines_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_lines" ADD CONSTRAINT "inventory_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_lines" ADD CONSTRAINT "inventory_lines_corrects_line_id_inventory_lines_id_fk" FOREIGN KEY ("corrects_line_id") REFERENCES "public"."inventory_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_actor_id_employees_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_corrects_transaction_id_inventory_transactions_id_fk" FOREIGN KEY ("corrects_transaction_id") REFERENCES "public"."inventory_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "physical_counts" ADD CONSTRAINT "physical_counts_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "physical_counts" ADD CONSTRAINT "physical_counts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "physical_counts" ADD CONSTRAINT "physical_counts_adjustment_transaction_id_inventory_transactions_id_fk" FOREIGN KEY ("adjustment_transaction_id") REFERENCES "public"."inventory_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "demo_drafts_session_idx" ON "demo_drafts" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_session_code_uq" ON "employees" USING btree ("session_id","code");--> statement-breakpoint
CREATE INDEX "inventory_lines_session_product_idx" ON "inventory_lines" USING btree ("session_id","product_id");--> statement-breakpoint
CREATE INDEX "inventory_lines_transaction_idx" ON "inventory_lines" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "inventory_lines_corrects_idx" ON "inventory_lines" USING btree ("corrects_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_transactions_idempotency_uq" ON "inventory_transactions" USING btree ("session_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "inventory_transactions_session_confirmed_idx" ON "inventory_transactions" USING btree ("session_id","confirmed_at");--> statement-breakpoint
CREATE INDEX "inventory_transactions_corrects_idx" ON "inventory_transactions" USING btree ("corrects_transaction_id");--> statement-breakpoint
CREATE INDEX "inventory_transactions_service_idx" ON "inventory_transactions" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "physical_counts_session_product_idx" ON "physical_counts" USING btree ("session_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_session_code_uq" ON "products" USING btree ("session_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "services_session_reference_uq" ON "services" USING btree ("session_id","reference");--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_session_code_uq" ON "suppliers" USING btree ("session_id","code");