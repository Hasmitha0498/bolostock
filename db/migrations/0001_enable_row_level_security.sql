-- Lock every table against direct client access (for example Supabase's auto-generated
-- REST API with the public anon key). No policies are defined, so only the table owner,
-- which is the role the BoloStock server connects as, can read or write these tables.
ALTER TABLE "demo_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "employees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inventory_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "demo_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "physical_counts" ENABLE ROW LEVEL SECURITY;
