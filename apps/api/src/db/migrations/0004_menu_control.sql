ALTER TABLE "categories" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "item_variants" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
-- The owner now orders categories from the settings; start from the order the customer menu showed.
UPDATE "categories" SET "sort" = CASE "id"
  WHEN 'shawarma' THEN 0 WHEN 'shawarma_lamb' THEN 10 WHEN 'sandwiches' THEN 20 WHEN 'crispy' THEN 30
  WHEN 'meals' THEN 40 WHEN 'sharqi' THEN 50 WHEN 'grills' THEN 60 WHEN 'pizza' THEN 70
  WHEN 'salads' THEN 80 WHEN 'cake' THEN 90 WHEN 'drinks' THEN 100 ELSE "sort" END;
