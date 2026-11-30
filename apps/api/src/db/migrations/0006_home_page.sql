CREATE TABLE "home_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"price" integer NOT NULL,
	"old_price" integer,
	"ends_at" timestamp with time zone,
	"item_id" uuid,
	"image_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_offers_price_check" CHECK ("home_offers"."price" > 0)
);
--> statement-breakpoint
CREATE TABLE "home_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"image_url" text NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "home_offers" ADD CONSTRAINT "home_offers_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Starting content: what the home page showed while it was hard-coded (sample offers, and the
-- strip photos shipped in apps/web/public/images; /images/sample/* are temporary stock photos).
INSERT INTO "home_offers" ("tag", "title", "description", "price", "old_price", "ends_at", "sort") VALUES
	('عرض اليوم', 'وجبة شاورما لشخص', 'ساندويش + بطاطا + ثومية + مشروب', 3000, 3700, '2026-11-29T23:59:00+02:00', 0),
	('للعيلة', 'وجبة كرسبي عائلي', 'الجمعة والسبت فقط', 12000, 13500, '2026-12-05T23:59:00+02:00', 10),
	('كل خميس', 'خميس الفرشوحة', 'فرشوحة دبل الدبل بسعر خاص', 2400, 2700, '2026-12-03T23:59:00+02:00', 20);
--> statement-breakpoint
INSERT INTO "home_photos" ("image_url", "alt", "sort") VALUES
	('/images/photo-spit.jpg', 'سيخ الشاورما في مطعم بلدنا', 0),
	('/images/sample/sample-front.jpg', 'واجهة المطعم', 10),
	('/images/sample/sample-saj.jpg', 'خبز الصاج', 20),
	('/images/sample/sample-grill.jpg', 'طبق مشاوي', 30),
	('/images/sample/sample-hall.jpg', 'صالة المطعم', 40),
	('/images/sample/sample-crispy.jpg', 'وجبة كرسبي', 50),
	('/images/sample/sample-chef.jpg', 'الشيف على المشاوي', 60),
	('/images/sample/sample-cake.jpg', 'قطعة كيك', 70);
