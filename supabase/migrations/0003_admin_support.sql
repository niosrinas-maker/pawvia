-- Pawvia Phase 3 Admin Support Migration (Idempotent)
-- Paste into Supabase SQL Editor after 0001_pawvia_core.sql and 0002_seed_demo.sql.

-- ============================================================================
-- 1. Banners Table & RLS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_en text NOT NULL,
  title_ar text NOT NULL,
  subtitle_en text NOT NULL DEFAULT '',
  subtitle_ar text NOT NULL DEFAULT '',
  image_url text NULL,
  cta_href text NOT NULL DEFAULT '/shop',
  placement text NOT NULL CHECK (placement IN ('announcement', 'hero_strip', 'campaign')),
  starts_at timestamptz NULL,
  ends_at timestamptz NULL,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_banners_updated_at ON public.banners;
CREATE TRIGGER trg_banners_updated_at
  BEFORE UPDATE ON public.banners
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_banners_placement_active
  ON public.banners (placement, is_active, sort_order);

ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "banners_public_read_active" ON public.banners;
CREATE POLICY "banners_public_read_active"
  ON public.banners FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

DROP POLICY IF EXISTS "banners_admin_all" ON public.banners;
CREATE POLICY "banners_admin_all"
  ON public.banners FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 2. Admin-Only SECURITY DEFINER Reporting RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_low_stock()
RETURNS TABLE (
  variant_id uuid,
  product_id uuid,
  product_slug text,
  product_name_en text,
  product_sku text,
  variant_sku text,
  size text,
  color_name text,
  color_hex text,
  stock_qty int,
  low_stock_threshold int
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    pv.id AS variant_id,
    p.id AS product_id,
    p.slug AS product_slug,
    p.name_en AS product_name_en,
    p.sku AS product_sku,
    pv.sku AS variant_sku,
    pv.size,
    pv.color_name,
    pv.color_hex,
    pv.stock_qty,
    pv.low_stock_threshold
  FROM public.product_variants pv
  INNER JOIN public.products p ON p.id = pv.product_id
  WHERE p.is_active = true
    AND pv.stock_qty <= pv.low_stock_threshold
  ORDER BY pv.stock_qty ASC, p.name_en ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_customer_summary()
RETURNS TABLE (
  customer_key text,
  user_id uuid,
  customer_name text,
  phone text,
  email text,
  order_count bigint,
  total_spent_kwd numeric(10,3),
  last_order_at timestamptz,
  pets jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH aggregated_orders AS (
    SELECT
      COALESCE(o.user_id::text, o.phone) AS c_key,
      MAX(o.user_id::text)::uuid AS uid,
      (ARRAY_AGG(o.customer_name ORDER BY o.created_at DESC))[1] AS latest_name,
      (ARRAY_AGG(o.phone ORDER BY o.created_at DESC))[1] AS latest_phone,
      MAX(NULLIF(o.email, '')) AS latest_email,
      COUNT(*)::bigint AS ord_count,
      COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.total_kwd ELSE 0 END), 0)::numeric(10,3) AS spent,
      MAX(o.created_at) AS last_at
    FROM public.orders o
    GROUP BY COALESCE(o.user_id::text, o.phone)
  ),
  pet_agg AS (
    SELECT
      pp.user_id,
      jsonb_agg(
        jsonb_build_object(
          'id', pp.id,
          'name', pp.name,
          'species', pp.species,
          'recommended_size', pp.recommended_size
        )
        ORDER BY pp.created_at ASC
      ) AS pets_json
    FROM public.pet_profiles pp
    GROUP BY pp.user_id
  )
  SELECT
    ao.c_key AS customer_key,
    ao.uid AS user_id,
    ao.latest_name AS customer_name,
    ao.latest_phone AS phone,
    ao.latest_email AS email,
    ao.ord_count AS order_count,
    ao.spent AS total_spent_kwd,
    ao.last_at AS last_order_at,
    COALESCE(pa.pets_json, '[]'::jsonb) AS pets
  FROM aggregated_orders ao
  LEFT JOIN pet_agg pa ON pa.user_id = ao.uid
  ORDER BY ao.last_at DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_low_stock() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_low_stock() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_customer_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_customer_summary() TO authenticated;
