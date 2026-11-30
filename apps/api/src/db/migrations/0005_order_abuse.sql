CREATE TABLE "blocked_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"order_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_clients_kind_ck" CHECK ("blocked_clients"."kind" in ('phone', 'device'))
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "spam_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "blocked_clients_lookup_idx" ON "blocked_clients" USING btree ("kind","value");--> statement-breakpoint
CREATE INDEX "orders_phone_idx" ON "orders" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "orders_device_idx" ON "orders" USING btree ("device_id");