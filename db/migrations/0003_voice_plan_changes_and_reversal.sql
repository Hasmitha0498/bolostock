CREATE TYPE "public"."plan_change_kind" AS ENUM('BOOK', 'CANCEL', 'RECIPE');--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'REVERSE';--> statement-breakpoint
CREATE TABLE "plan_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" "plan_change_kind" NOT NULL,
	"source" text NOT NULL,
	"transcript" text,
	"actor_id" uuid,
	"service_id" uuid,
	"service_type" text,
	"before" jsonb,
	"after" jsonb,
	"draft_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_changes_source_ck" CHECK ("plan_changes"."source" IN ('VOICE', 'SCREEN'))
);
--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD COLUMN "reverses_transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "plan_changes" ADD CONSTRAINT "plan_changes_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_changes" ADD CONSTRAINT "plan_changes_actor_id_employees_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_changes" ADD CONSTRAINT "plan_changes_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_changes_session_created_idx" ON "plan_changes" USING btree ("session_id","created_at");--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_reverses_transaction_id_inventory_transactions_id_fk" FOREIGN KEY ("reverses_transaction_id") REFERENCES "public"."inventory_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_transactions_reverses_uq" ON "inventory_transactions" USING btree ("reverses_transaction_id");--> statement-breakpoint
ALTER TABLE "plan_changes" ENABLE ROW LEVEL SECURITY;
