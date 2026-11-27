-- Staff side: payment review audit, logout revocation, one open table call per type per table.
-- Additive only; safe while an older API build is running against the same database.

ALTER TABLE "orders" ADD COLUMN "payment_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "sessions_valid_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "table_calls" ADD COLUMN "resolved_by" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_payment_reviewed_by_staff_id_fk" FOREIGN KEY ("payment_reviewed_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_calls" ADD CONSTRAINT "table_calls_resolved_by_staff_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "table_calls_open_uq" ON "table_calls" USING btree ("table_id","type") WHERE "table_calls"."resolved_at" is null;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_name_unique" UNIQUE("name");