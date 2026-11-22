-- No orders exist before launch, so the NOT NULL columns need no backfill.

ALTER TABLE "orders" DROP CONSTRAINT "orders_code_unique";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "business_date" date NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "access_token" text DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_deadline" timestamp with time zone NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "expired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_day_code_uq" UNIQUE("business_date","code");