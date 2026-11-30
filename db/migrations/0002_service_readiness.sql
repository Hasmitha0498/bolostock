CREATE TABLE "service_material_requirements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"service_type" text NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_requirements_quantity_ck" CHECK ("service_material_requirements"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "status" text DEFAULT 'BOOKED' NOT NULL;--> statement-breakpoint
ALTER TABLE "service_material_requirements" ADD CONSTRAINT "service_material_requirements_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_material_requirements" ADD CONSTRAINT "service_material_requirements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "service_requirements_session_type_product_uq" ON "service_material_requirements" USING btree ("session_id","service_type","product_id");--> statement-breakpoint
CREATE INDEX "services_session_scheduled_idx" ON "services" USING btree ("session_id","scheduled_at");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_status_ck" CHECK ("services"."status" IN ('BOOKED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "service_material_requirements" ENABLE ROW LEVEL SECURITY;
