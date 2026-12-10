-- Pawvia Core Database Schema & RLS Policies (Idempotent)
-- Paste into Supabase SQL Editor and run once (safe to re-run).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- ============================================================================
-- 2. Core Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  description_en text NOT NULL DEFAULT '',
  description_ar text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (
    category IN (
      'clothing',
      'collars_leashes',
      'toys',
      'bowls_feeders',
      'beds_grooming',
      'accessories'
    )
  ),
  pet_types text[] NOT NULL DEFAULT '{}' CHECK (
    pet_types <@ ARRAY['dog', 'cat', 'bird', 'small_pet']::text[]
  ),
  price_kwd numeric(10,3) NOT NULL CHECK (price_kwd >= 0),
  sale_price_kwd numeric(10,3) NULL CHECK (
    sale_price_kwd IS NULL OR (sale_price_kwd >= 0 AND sale_price_kwd <= price_kwd)
  ),
  sku text UNIQUE NOT NULL,
  images jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_3d_url text NULL,
  animation_config jsonb NOT NULL DEFAULT '{
    "version": 1,
    "preset": "levitation",
    "speed": "medium",
    "autoPlay": true,
    "stage": "warm_cream",
    "intensity": 60
  }'::jsonb,
  tags text[] NOT NULL DEFAULT '{}',
  bundle_with uuid[] NOT NULL DEFAULT '{}',
  bundle_discount_percent int NOT NULL DEFAULT 15 CHECK (
    bundle_discount_percent >= 0 AND bundle_discount_percent <= 90
  ),
  is_new boolean NOT NULL DEFAULT false,
  is_best_seller boolean NOT NULL DEFAULT false,
  is_featured boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products (slug);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON public.products (is_active);
CREATE INDEX IF NOT EXISTS idx_products_featured_active ON public.products (is_featured, is_active);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  size text NOT NULL CHECK (size IN ('XS', 'S', 'M', 'L', 'XL')),
  color_name text NOT NULL,
  color_hex text NOT NULL,
  stock_qty int NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  sku text UNIQUE NOT NULL,
  low_stock_threshold int NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text UNIQUE NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  phone text NOT NULL,
  email text NULL,
  governorate text NOT NULL,
  area text NOT NULL,
  block text NOT NULL,
  street text NOT NULL,
  avenue text NULL,
  house_building text NOT NULL,
  floor_flat text NULL,
  paci_number text NULL,
  map_lat double precision NULL,
  map_lng double precision NULL,
  delivery_type text NOT NULL,
  delivery_slot text NULL,
  payment_method text NOT NULL CHECK (
    payment_method IN ('knet', 'apple_pay', 'card', 'cod', 'whatsapp')
  ),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (
    payment_status IN ('pending', 'paid', 'failed', 'refunded')
  ),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'packed', 'out_for_delivery', 'delivered', 'cancelled')
  ),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal_kwd numeric(10,3) NOT NULL CHECK (subtotal_kwd >= 0),
  discount_kwd numeric(10,3) NOT NULL DEFAULT 0 CHECK (discount_kwd >= 0),
  delivery_fee_kwd numeric(10,3) NOT NULL DEFAULT 0 CHECK (delivery_fee_kwd >= 0),
  credit_used_kwd numeric(10,3) NOT NULL DEFAULT 0 CHECK (credit_used_kwd >= 0),
  total_kwd numeric(10,3) NOT NULL CHECK (total_kwd >= 0),
  coupon_code text NULL,
  notes text NULL,
  gateway_ref text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);

CREATE TABLE IF NOT EXISTS public.pet_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  species text NOT NULL CHECK (species IN ('dog', 'cat', 'bird', 'small_pet')),
  breed text NULL,
  birthday date NULL,
  weight_kg numeric(6,2) NULL CHECK (weight_kg IS NULL OR weight_kg >= 0),
  chest_cm numeric(6,2) NULL CHECK (chest_cm IS NULL OR chest_cm >= 0),
  back_length_cm numeric(6,2) NULL CHECK (back_length_cm IS NULL OR back_length_cm >= 0),
  neck_cm numeric(6,2) NULL CHECK (neck_cm IS NULL OR neck_cm >= 0),
  recommended_size text NULL CHECK (
    recommended_size IS NULL OR recommended_size IN ('XS', 'S', 'M', 'L', 'XL')
  ),
  photo_url text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pet_profiles_user_id ON public.pet_profiles (user_id);

CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  type text NOT NULL CHECK (type IN ('percent', 'fixed')),
  value numeric(10,3) NOT NULL CHECK (value > 0),
  min_order_kwd numeric(10,3) NOT NULL DEFAULT 0 CHECK (min_order_kwd >= 0),
  max_uses int NULL CHECK (max_uses IS NULL OR max_uses > 0),
  uses_count int NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  per_customer_limit int NULL CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
  starts_at timestamptz NULL,
  expires_at timestamptz NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL,
  body text NOT NULL,
  pet_name text NULL,
  pet_photo_urls text[] NOT NULL DEFAULT '{}',
  is_verified_purchase boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_id ON public.reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews (status);

-- ============================================================================
-- 3. Row-Level Security (RLS)
-- ============================================================================

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pet_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

-- products policies
DROP POLICY IF EXISTS "products_public_read_active" ON public.products;
CREATE POLICY "products_public_read_active"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "products_admin_all" ON public.products;
CREATE POLICY "products_admin_all"
  ON public.products FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- product_variants policies
DROP POLICY IF EXISTS "variants_public_read_active_product" ON public.product_variants;
CREATE POLICY "variants_public_read_active_product"
  ON public.product_variants FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variants.product_id AND p.is_active = true
    )
  );

DROP POLICY IF EXISTS "variants_admin_all" ON public.product_variants;
CREATE POLICY "variants_admin_all"
  ON public.product_variants FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- orders policies (creation uses SECURITY DEFINER RPC in Phase 4)
DROP POLICY IF EXISTS "orders_owner_select" ON public.orders;
CREATE POLICY "orders_owner_select"
  ON public.orders FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "orders_admin_select" ON public.orders;
CREATE POLICY "orders_admin_select"
  ON public.orders FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
CREATE POLICY "orders_admin_update"
  ON public.orders FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- pet_profiles policies
DROP POLICY IF EXISTS "pet_profiles_owner_all" ON public.pet_profiles;
CREATE POLICY "pet_profiles_owner_all"
  ON public.pet_profiles FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pet_profiles_admin_read" ON public.pet_profiles;
CREATE POLICY "pet_profiles_admin_read"
  ON public.pet_profiles FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- coupons policies (no public select; validation via RPC in Phase 4)
DROP POLICY IF EXISTS "coupons_admin_all" ON public.coupons;
CREATE POLICY "coupons_admin_all"
  ON public.coupons FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- reviews policies
DROP POLICY IF EXISTS "reviews_public_read_approved" ON public.reviews;
CREATE POLICY "reviews_public_read_approved"
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS "reviews_owner_read_own" ON public.reviews;
CREATE POLICY "reviews_owner_read_own"
  ON public.reviews FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "reviews_owner_insert_pending" ON public.reviews;
CREATE POLICY "reviews_owner_insert_pending"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "reviews_admin_all" ON public.reviews;
CREATE POLICY "reviews_admin_all"
  ON public.reviews FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 4. Storage Buckets & Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'models-3d',
  'models-3d',
  true,
  20971520,
  ARRAY['model/gltf-binary', 'model/gltf+json', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "pawvia_storage_public_read" ON storage.objects;
CREATE POLICY "pawvia_storage_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id IN ('product-images', 'models-3d'));

DROP POLICY IF EXISTS "pawvia_storage_admin_insert" ON storage.objects;
CREATE POLICY "pawvia_storage_admin_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id IN ('product-images', 'models-3d') AND public.is_admin());

DROP POLICY IF EXISTS "pawvia_storage_admin_update" ON storage.objects;
CREATE POLICY "pawvia_storage_admin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id IN ('product-images', 'models-3d') AND public.is_admin())
  WITH CHECK (bucket_id IN ('product-images', 'models-3d') AND public.is_admin());

DROP POLICY IF EXISTS "pawvia_storage_admin_delete" ON storage.objects;
CREATE POLICY "pawvia_storage_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id IN ('product-images', 'models-3d') AND public.is_admin());

DROP POLICY IF EXISTS "pawvia_reviews_user_insert" ON storage.objects;
CREATE POLICY "pawvia_reviews_user_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = 'reviews'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'avif')
  );

DROP POLICY IF EXISTS "pawvia_reviews_user_delete" ON storage.objects;
CREATE POLICY "pawvia_reviews_user_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = 'reviews'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

-- ============================================================================
-- 5. Seed Data
-- ============================================================================

INSERT INTO public.coupons (code, type, value, min_order_kwd, is_active)
VALUES ('PAWVIAVIP', 'percent', 10.000, 0.000, true)
ON CONFLICT (code) DO NOTHING;
