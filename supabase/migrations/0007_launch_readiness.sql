-- ============================================================================
-- 0007_launch_readiness.sql
-- 1. SQL view product_rating_summary over approved reviews
-- 2. Per-product clothing size_chart jsonb column on products
-- 3. Widen product_variants.size check constraint for category-specific options
-- Safe to run repeatedly (idempotent).
-- ============================================================================

-- 1. Single source of truth for approved product ratings
CREATE OR REPLACE VIEW public.product_rating_summary AS
SELECT
  r.product_id,
  ROUND(AVG(r.rating)::numeric, 1)::double precision AS avg_rating,
  COUNT(*)::int AS review_count
FROM public.reviews r
WHERE r.status = 'approved'
GROUP BY r.product_id;

GRANT SELECT ON public.product_rating_summary TO anon, authenticated;

-- 2. Per-product garment size chart (XS..XL -> {neck_cm, chest_cm, back_length_cm})
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS size_chart jsonb NULL;

-- 3. Allow category-specific variant options (e.g., 350ml, 650ml, Adjustable (One Size), 55 cm)
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'product_variants'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%size%'
  LOOP
    EXECUTE format('ALTER TABLE public.product_variants DROP CONSTRAINT IF EXISTS %I', v_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.product_variants
  ADD CONSTRAINT product_variants_size_nonempty CHECK (length(trim(size)) >= 1);
