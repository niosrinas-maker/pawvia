-- Pawvia V2 Admin Studio, Storage RLS, Merchandising Policies & Subscriptions Summary (Idempotent)
-- Migration 0014: Safe to re-run repeatedly in the Supabase SQL Editor after 0001-0013.

-- ============================================================================
-- 1. Ensure products.model_3d_url exists cleanly
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS model_3d_url text NULL;

-- ============================================================================
-- 2. Explicit Storage RLS Policies for v2 media, spin frames, collections & tips
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "pawvia_storage_v2_media_public_read" ON storage.objects;
CREATE POLICY "pawvia_storage_v2_media_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'product-images'
    AND (
      name LIKE 'products/%/media/%'
      OR name LIKE 'products/%/spin/%'
      OR name LIKE 'collections/%'
      OR name LIKE 'tips/%'
    )
  );

DROP POLICY IF EXISTS "pawvia_storage_v2_admin_insert" ON storage.objects;
CREATE POLICY "pawvia_storage_v2_admin_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND (
      name LIKE 'products/%/media/%'
      OR name LIKE 'products/%/spin/%'
      OR name LIKE 'collections/%'
      OR name LIKE 'tips/%'
    )
  );

DROP POLICY IF EXISTS "pawvia_storage_v2_admin_update" ON storage.objects;
CREATE POLICY "pawvia_storage_v2_admin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND (
      name LIKE 'products/%/media/%'
      OR name LIKE 'products/%/spin/%'
      OR name LIKE 'collections/%'
      OR name LIKE 'tips/%'
    )
  )
  WITH CHECK (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND (
      name LIKE 'products/%/media/%'
      OR name LIKE 'products/%/spin/%'
      OR name LIKE 'collections/%'
      OR name LIKE 'tips/%'
    )
  );

DROP POLICY IF EXISTS "pawvia_storage_v2_admin_delete" ON storage.objects;
CREATE POLICY "pawvia_storage_v2_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND (
      name LIKE 'products/%/media/%'
      OR name LIKE 'products/%/spin/%'
      OR name LIKE 'collections/%'
      OR name LIKE 'tips/%'
    )
  );

-- ============================================================================
-- 3. Enforce is_admin() write/read policies across all new v2 tables
-- ============================================================================

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can manage collections" ON public.collections;
CREATE POLICY "Admin can manage collections"
  ON public.collections
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.pet_tips ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can manage pet tips" ON public.pet_tips;
CREATE POLICY "Admin can manage pet tips"
  ON public.pet_tips
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can manage product media" ON public.product_media;
CREATE POLICY "Admin can manage product media"
  ON public.product_media
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can manage store settings" ON public.store_settings;
CREATE POLICY "Admin can manage store settings"
  ON public.store_settings
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.breeds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can manage breeds" ON public.breeds;
CREATE POLICY "Admin can manage breeds"
  ON public.breeds
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin can view all subscriptions" ON public.subscriptions;
CREATE POLICY "Admin can view all subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admin manages subscriptions" ON public.subscriptions;
CREATE POLICY "Admin manages subscriptions"
  ON public.subscriptions
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 4. admin_subscription_summary() RPC (Admin Only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_subscription_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuwait')::date;
  v_active_count int := 0;
  v_paused_count int := 0;
  v_cancelled_count int := 0;
  v_upcoming_7d int := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status = 'active')::int,
    COUNT(*) FILTER (WHERE status = 'paused')::int,
    COUNT(*) FILTER (WHERE status = 'cancelled')::int,
    COUNT(*) FILTER (
      WHERE status = 'active'
        AND next_run_on IS NOT NULL
        AND next_run_on >= v_today
        AND next_run_on <= (v_today + 7)
    )::int
  INTO v_active_count, v_paused_count, v_cancelled_count, v_upcoming_7d
  FROM public.subscriptions;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'user_id', s.user_id,
        'source_order_id', s.source_order_id,
        'order_number', o.order_number,
        'customer_name', COALESCE(o.customer_name, 'Customer'),
        'phone', COALESCE(o.phone, ''),
        'items', s.items,
        'interval_weeks', s.interval_weeks,
        'next_run_on', s.next_run_on,
        'status', s.status,
        'address', s.address,
        'created_at', s.created_at
      )
      ORDER BY
        CASE s.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
        s.next_run_on ASC NULLS LAST,
        s.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.subscriptions s
  LEFT JOIN public.orders o ON o.id = s.source_order_id;

  RETURN jsonb_build_object(
    'active_count', v_active_count,
    'paused_count', v_paused_count,
    'cancelled_count', v_cancelled_count,
    'upcoming_7_days_count', v_upcoming_7d,
    'subscriptions', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_subscription_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_subscription_summary() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_subscription_summary() TO authenticated;
