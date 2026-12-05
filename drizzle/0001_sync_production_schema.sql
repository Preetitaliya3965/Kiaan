-- Safe, idempotent production schema migration for KIAAN CAFE POS.
-- Preserves all existing tables, columns (including legacy settings columns), and rows.

CREATE TABLE IF NOT EXISTS "offers" (
  "id" serial PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "code" text NOT NULL UNIQUE,
  "discount_type" text DEFAULT 'percent' NOT NULL,
  "discount_value" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "min_order_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "max_discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "description" text DEFAULT '',
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "staff_sessions" (
  "id" serial PRIMARY KEY NOT NULL,
  "token_hash" text NOT NULL UNIQUE,
  "employee_id" integer NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "customer_id" integer,
  ADD COLUMN IF NOT EXISTS "customer_name" text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "customer_phone" text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "selected_offer_id" integer,
  ADD COLUMN IF NOT EXISTS "manual_discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "item_discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "bill_discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "additional_charges" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "subtotal" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "cgst_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "sgst_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "tax_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "total_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "payment_method" text DEFAULT 'cash' NOT NULL,
  ADD COLUMN IF NOT EXISTS "payment_status" text DEFAULT 'unpaid' NOT NULL,
  ADD COLUMN IF NOT EXISTS "bill_id" integer,
  ADD COLUMN IF NOT EXISTS "bill_number" text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "kot_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "last_kot_at" timestamp;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_customer_id_customers_id_fk'
  ) THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_customer_id_customers_id_fk"
      FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_selected_offer_id_offers_id_fk'
  ) THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_selected_offer_id_offers_id_fk"
      FOREIGN KEY ("selected_offer_id") REFERENCES "offers"("id") ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE "order_items"
  ADD COLUMN IF NOT EXISTS "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "variant_name" text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "addons_json" jsonb DEFAULT '[]'::jsonb NOT NULL;

ALTER TABLE "bills"
  ADD COLUMN IF NOT EXISTS "additional_charges" numeric(12, 2) DEFAULT '0.00' NOT NULL;

ALTER TABLE "bill_items"
  ADD COLUMN IF NOT EXISTS "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL;

ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "short_code" text DEFAULT '' NOT NULL,
  ADD COLUMN IF NOT EXISTS "image_url" text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "is_favorite" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "addons" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "track_inventory" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "stock_quantity" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "low_stock_threshold" numeric(12, 2) DEFAULT '5.00' NOT NULL,
  ADD COLUMN IF NOT EXISTS "unit" text DEFAULT 'pcs' NOT NULL;

ALTER TABLE "settings"
  ADD COLUMN IF NOT EXISTS "fssai_number" text DEFAULT '' NOT NULL,
  ADD COLUMN IF NOT EXISTS "loyalty_points_per_bill" integer DEFAULT 5 NOT NULL,
  ADD COLUMN IF NOT EXISTS "loyalty_min_bill_amount" numeric(10, 2) DEFAULT '150.00' NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "offers" TO "ai_studio_app_user";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "staff_sessions" TO "ai_studio_app_user";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "ai_studio_app_user";
  END IF;
END $$;
