-- Pawvia Admin Bulk Import v2: Safe Updates, Stale-Row Conflicts, Audit History & Undo (Idempotent)
-- Migration 0016: Safe to run repeatedly in the Supabase SQL Editor after 0001-0015.

-- ============================================================================
-- 1. Schema additions: products.photo_prefix & product_variants.updated_at
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS photo_prefix text NULL;

CREATE INDEX IF NOT EXISTS idx_products_photo_prefix_lower
  ON public.products (lower(photo_prefix))
  WHERE photo_prefix IS NOT NULL;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. Admin-only Audit Tables: import_batches & import_changes
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  mode text NOT NULL CHECK (
    mode IN ('create_drafts', 'update_prices_stock', 'update_drafts_full', 'undo')
  ),
  file_name text NULL,
  file_sha256 text NULL,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_batches_created_at
  ON public.import_batches (created_at DESC);

CREATE TABLE IF NOT EXISTS public.import_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.import_batches(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('product', 'variant')),
  entity_id uuid NOT NULL,
  field text NOT NULL,
  old_value jsonb NULL,
  new_value jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_changes_batch_id
  ON public.import_changes (batch_id);

CREATE INDEX IF NOT EXISTS idx_import_changes_entity
  ON public.import_changes (entity, entity_id);

ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_changes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "import_batches_admin_all" ON public.import_batches;
CREATE POLICY "import_batches_admin_all"
  ON public.import_batches FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "import_changes_admin_all" ON public.import_changes;
CREATE POLICY "import_changes_admin_all"
  ON public.import_changes FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.import_batches, public.import_changes FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.import_batches, public.import_changes TO authenticated;

-- ============================================================================
-- 3. SECURITY DEFINER Helper: log one field-level change only when modified
-- ============================================================================

CREATE OR REPLACE FUNCTION public._log_import_change(
  p_batch_id uuid,
  p_entity text,
  p_entity_id uuid,
  p_field text,
  p_old jsonb,
  p_new jsonb
)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (p_old IS NULL OR jsonb_typeof(p_old) = 'null')
     AND (p_new IS NULL OR jsonb_typeof(p_new) = 'null') THEN
    RETURN 0;
  END IF;

  IF p_old IS NOT DISTINCT FROM p_new THEN
    RETURN 0;
  END IF;

  INSERT INTO public.import_changes (batch_id, entity, entity_id, field, old_value, new_value)
  VALUES (p_batch_id, p_entity, p_entity_id, p_field, p_old, p_new);

  RETURN 1;
END;
$$;

REVOKE ALL ON FUNCTION public._log_import_change(uuid, text, uuid, text, jsonb, jsonb) FROM PUBLIC, anon;

-- ============================================================================
-- 4. Extended Transactional RPC: admin_bulk_import_products(payload jsonb)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_bulk_import_products(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode text := COALESCE(NULLIF(trim(payload ->> 'mode'), ''), 'create_drafts');
  v_stock_mode text := COALESCE(NULLIF(trim(payload ->> 'stock_mode'), ''), 'add');
  v_update_drafts boolean := COALESCE((payload ->> 'update_existing_drafts')::boolean, false);
  v_overwrite_conflicts boolean := COALESCE((payload ->> 'overwrite_conflicts')::boolean, false);
  v_file_name text := NULLIF(trim(COALESCE(payload ->> 'file_name', '')), '');
  v_file_sha256 text := NULLIF(trim(COALESCE(payload ->> 'file_sha256', '')), '');
  v_products jsonb := COALESCE(payload -> 'products', '[]'::jsonb);

  v_batch_id uuid;
  v_item jsonb;
  v_var jsonb;
  v_slug text;
  v_existing public.products%ROWTYPE;
  v_existing_var public.product_variants%ROWTYPE;
  v_product_id uuid;
  v_variant_id uuid;

  v_price numeric(10,3);
  v_sale_price numeric(10,3);
  v_sub_discount numeric(4,1);
  v_master_sku text;
  v_photo_prefix text;
  v_csv_updated_at timestamptz;
  v_var_csv_updated_at timestamptz;
  v_var_sku text;
  v_var_size text;
  v_var_dim text;
  v_var_hex text;
  v_var_price numeric(10,3);
  v_var_sale numeric(10,3);
  v_var_low_stock int;
  v_var_stock_input int;
  v_new_stock int;

  v_created_products int := 0;
  v_updated_products int := 0;
  v_created_variants int := 0;
  v_updated_variants int := 0;
  v_changes_count int := 0;
  v_var_count int := 0;
  v_is_update boolean := false;

  v_skipped_slugs jsonb := '[]'::jsonb;
  v_conflicts jsonb := '[]'::jsonb;
  v_results jsonb := '[]'::jsonb;
  v_default_anim jsonb := '{
    "version": 1,
    "preset": "levitation",
    "speed": "medium",
    "autoPlay": true,
    "stage": "warm_cream",
    "intensity": 60
  }'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('create_drafts', 'update_prices_stock', 'update_drafts_full') THEN
    RAISE EXCEPTION 'Invalid import mode: %', v_mode USING ERRCODE = '22023';
  END IF;

  IF v_stock_mode NOT IN ('add', 'set') THEN
    RAISE EXCEPTION 'Invalid stock_mode: %', v_stock_mode USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_products) <> 'array' THEN
    RAISE EXCEPTION 'payload.products must be an array' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.import_batches (admin_user_id, mode, file_name, file_sha256, summary)
  VALUES (auth.uid(), v_mode, v_file_name, v_file_sha256, '{}'::jsonb)
  RETURNING id INTO v_batch_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_products)
  LOOP
    v_slug := lower(trim(COALESCE(v_item ->> 'slug', '')));
    IF v_slug = '' OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION 'Invalid product slug: %', COALESCE(v_item ->> 'slug', '') USING ERRCODE = '22023';
    END IF;

    v_csv_updated_at := CASE
      WHEN NULLIF(trim(COALESCE(v_item ->> 'csv_updated_at', '')), '') IS NULL THEN NULL
      ELSE (v_item ->> 'csv_updated_at')::timestamptz
    END;

    SELECT * INTO v_existing
    FROM public.products
    WHERE slug = v_slug
    FOR UPDATE;

    -- ========================================================================
    -- MODE B: update_prices_stock (live + drafts; only price/sale/stock/threshold)
    -- ========================================================================
    IF v_mode = 'update_prices_stock' THEN
      IF NOT FOUND THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'reason', 'Product slug not found for update')
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'skipped', 'variant_count', 0, 'reason', 'Product not found')
        );
        CONTINUE;
      END IF;

      IF v_csv_updated_at IS NOT NULL
         AND NOT v_overwrite_conflicts
         AND v_existing.updated_at > (v_csv_updated_at + interval '1 second') THEN
        v_conflicts := v_conflicts || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'sku', NULL,
            'csv_updated_at', v_csv_updated_at,
            'db_updated_at', v_existing.updated_at
          )
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'conflict', 'variant_count', 0, 'reason', 'Product updated since CSV export')
        );
        CONTINUE;
      END IF;

      v_price := CASE
        WHEN NULLIF(trim(COALESCE(v_item ->> 'price_kwd', '')), '') IS NULL THEN v_existing.price_kwd
        ELSE round((v_item ->> 'price_kwd')::numeric, 3)
      END;
      v_sale_price := CASE
        WHEN NOT (v_item ? 'sale_price_kwd') THEN v_existing.sale_price_kwd
        WHEN NULLIF(trim(COALESCE(v_item ->> 'sale_price_kwd', '')), '') IS NULL THEN NULL
        ELSE round((v_item ->> 'sale_price_kwd')::numeric, 3)
      END;

      IF v_price < 0 THEN
        RAISE EXCEPTION 'price_kwd cannot be negative for slug %', v_slug USING ERRCODE = '22023';
      END IF;
      IF v_sale_price IS NOT NULL AND v_sale_price >= v_price THEN
        RAISE EXCEPTION 'sale_price_kwd (%) must be lower than price_kwd (%) for slug %',
          v_sale_price, v_price, v_slug USING ERRCODE = '22023';
      END IF;

      IF v_existing.price_kwd IS DISTINCT FROM v_price
         OR v_existing.sale_price_kwd IS DISTINCT FROM v_sale_price THEN
        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'product', v_existing.id, 'price_kwd',
          to_jsonb(v_existing.price_kwd), to_jsonb(v_price)
        );
        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'product', v_existing.id, 'sale_price_kwd',
          to_jsonb(v_existing.sale_price_kwd), to_jsonb(v_sale_price)
        );

        UPDATE public.products
        SET price_kwd = v_price, sale_price_kwd = v_sale_price
        WHERE id = v_existing.id;
        v_updated_products := v_updated_products + 1;
      END IF;

      v_var_count := 0;
      FOR v_var IN SELECT * FROM jsonb_array_elements(COALESCE(v_item -> 'variants', '[]'::jsonb))
      LOOP
        v_var_sku := upper(trim(COALESCE(v_var ->> 'sku', '')));
        v_var_size := trim(COALESCE(v_var ->> 'size', ''));
        v_var_dim := COALESCE(NULLIF(trim(COALESCE(v_var ->> 'dimension_label', '')), ''), '');
        v_var_hex := upper(COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_hex', '')), ''), '#3B2318'));

        v_existing_var := NULL;
        IF v_var_sku <> '' THEN
          SELECT * INTO v_existing_var
          FROM public.product_variants
          WHERE product_id = v_existing.id AND upper(sku) = v_var_sku
          FOR UPDATE;
        END IF;

        IF v_existing_var.id IS NULL THEN
          SELECT * INTO v_existing_var
          FROM public.product_variants
          WHERE product_id = v_existing.id
            AND size = v_var_size
            AND COALESCE(dimension_label, '') = v_var_dim
            AND upper(color_hex) = v_var_hex
          FOR UPDATE;
        END IF;

        IF v_existing_var.id IS NULL THEN
          v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
            jsonb_build_object(
              'slug', v_slug,
              'reason', format('Variant %s not found on product %s', COALESCE(NULLIF(v_var_sku, ''), v_var_size), v_slug)
            )
          );
          CONTINUE;
        END IF;

        v_var_csv_updated_at := CASE
          WHEN NULLIF(trim(COALESCE(v_var ->> 'csv_updated_at', '')), '') IS NULL THEN v_csv_updated_at
          ELSE (v_var ->> 'csv_updated_at')::timestamptz
        END;

        IF v_var_csv_updated_at IS NOT NULL
           AND NOT v_overwrite_conflicts
           AND COALESCE(v_existing_var.updated_at, v_existing.updated_at) > (v_var_csv_updated_at + interval '1 second') THEN
          v_conflicts := v_conflicts || jsonb_build_array(
            jsonb_build_object(
              'slug', v_slug,
              'sku', v_existing_var.sku,
              'csv_updated_at', v_var_csv_updated_at,
              'db_updated_at', COALESCE(v_existing_var.updated_at, v_existing.updated_at)
            )
          );
          CONTINUE;
        END IF;

        v_var_stock_input := GREATEST(0, COALESCE((v_var ->> 'stock_qty')::int, 0));
        IF v_var ? 'stock_qty' AND NULLIF(trim(COALESCE(v_var ->> 'stock_qty', '')), '') IS NOT NULL THEN
          v_new_stock := CASE
            WHEN v_stock_mode = 'add' THEN GREATEST(0, v_existing_var.stock_qty + v_var_stock_input)
            ELSE GREATEST(0, v_var_stock_input)
          END;
        ELSE
          v_new_stock := v_existing_var.stock_qty;
        END IF;

        v_var_price := CASE
          WHEN NOT (v_var ? 'price_kwd') THEN v_existing_var.price_kwd
          WHEN NULLIF(trim(COALESCE(v_var ->> 'price_kwd', '')), '') IS NULL THEN NULL
          ELSE round((v_var ->> 'price_kwd')::numeric, 3)
        END;
        v_var_sale := CASE
          WHEN NOT (v_var ? 'sale_price_kwd') THEN v_existing_var.sale_price_kwd
          WHEN NULLIF(trim(COALESCE(v_var ->> 'sale_price_kwd', '')), '') IS NULL THEN NULL
          ELSE round((v_var ->> 'sale_price_kwd')::numeric, 3)
        END;
        v_var_low_stock := CASE
          WHEN NULLIF(trim(COALESCE(v_var ->> 'low_stock_threshold', '')), '') IS NULL THEN v_existing_var.low_stock_threshold
          ELSE GREATEST(0, (v_var ->> 'low_stock_threshold')::int)
        END;

        IF v_var_sale IS NOT NULL AND v_var_sale >= COALESCE(v_var_price, v_price) THEN
          RAISE EXCEPTION 'Variant sale_price_kwd (%) must be lower than price (%) for SKU %',
            v_var_sale, COALESCE(v_var_price, v_price), v_existing_var.sku USING ERRCODE = '22023';
        END IF;

        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'variant', v_existing_var.id, 'stock_qty',
          to_jsonb(v_existing_var.stock_qty), to_jsonb(v_new_stock)
        );
        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'variant', v_existing_var.id, 'price_kwd',
          to_jsonb(v_existing_var.price_kwd), to_jsonb(v_var_price)
        );
        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'variant', v_existing_var.id, 'sale_price_kwd',
          to_jsonb(v_existing_var.sale_price_kwd), to_jsonb(v_var_sale)
        );
        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'variant', v_existing_var.id, 'low_stock_threshold',
          to_jsonb(v_existing_var.low_stock_threshold), to_jsonb(v_var_low_stock)
        );

        UPDATE public.product_variants
        SET
          stock_qty = v_new_stock,
          price_kwd = v_var_price,
          sale_price_kwd = v_var_sale,
          low_stock_threshold = v_var_low_stock
        WHERE id = v_existing_var.id;

        v_var_count := v_var_count + 1;
        v_updated_variants := v_updated_variants + 1;
      END LOOP;

      v_results := v_results || jsonb_build_array(
        jsonb_build_object(
          'slug', v_slug,
          'status', CASE WHEN v_var_count > 0 OR v_existing.price_kwd IS DISTINCT FROM v_price OR v_existing.sale_price_kwd IS DISTINCT FROM v_sale_price THEN 'updated' ELSE 'skipped' END,
          'variant_count', v_var_count,
          'reason', NULL
        )
      );
      CONTINUE;
    END IF;

    -- ========================================================================
    -- MODE A & C: create_drafts or update_drafts_full
    -- ========================================================================
    v_price := round(COALESCE((v_item ->> 'price_kwd')::numeric, 0), 3);
    v_sale_price := CASE
      WHEN NULLIF(trim(COALESCE(v_item ->> 'sale_price_kwd', '')), '') IS NULL THEN NULL
      ELSE round((v_item ->> 'sale_price_kwd')::numeric, 3)
    END;

    IF v_sale_price IS NOT NULL AND v_sale_price >= v_price THEN
      RAISE EXCEPTION 'sale_price_kwd (%) must be lower than price_kwd (%) for slug %',
        v_sale_price, v_price, v_slug USING ERRCODE = '22023';
    END IF;

    v_sub_discount := CASE
      WHEN NULLIF(trim(COALESCE(v_item ->> 'subscription_discount_percent', '')), '') IS NULL THEN NULL
      ELSE round((v_item ->> 'subscription_discount_percent')::numeric, 1)
    END;
    v_photo_prefix := NULLIF(trim(COALESCE(v_item ->> 'photo_prefix', '')), '');

    IF jsonb_typeof(COALESCE(v_item -> 'variants', '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(COALESCE(v_item -> 'variants', '[]'::jsonb)) = 0 THEN
      RAISE EXCEPTION 'Product % must include at least one variant', v_slug USING ERRCODE = '22023';
    END IF;

    IF FOUND THEN
      IF v_existing.is_active = true THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'reason', 'Existing live product (is_active = true) is never overwritten in draft mode'
          )
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'skipped', 'variant_count', 0, 'reason', 'Existing live product skipped')
        );
        CONTINUE;
      END IF;

      IF v_mode = 'create_drafts' AND NOT v_update_drafts THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'reason', 'Existing draft slug skipped')
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'skipped', 'variant_count', 0, 'reason', 'Existing draft slug skipped')
        );
        CONTINUE;
      END IF;

      IF v_csv_updated_at IS NOT NULL
         AND NOT v_overwrite_conflicts
         AND v_existing.updated_at > (v_csv_updated_at + interval '1 second') THEN
        v_conflicts := v_conflicts || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'sku', NULL,
            'csv_updated_at', v_csv_updated_at,
            'db_updated_at', v_existing.updated_at
          )
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'conflict', 'variant_count', 0, 'reason', 'Draft modified since CSV export')
        );
        CONTINUE;
      END IF;

      v_is_update := true;
      v_product_id := v_existing.id;

      -- Log field-level product diffs cleanly before updating
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'name_en', to_jsonb(v_existing.name_en), to_jsonb(trim(v_item ->> 'name_en')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'name_ar', to_jsonb(v_existing.name_ar), to_jsonb(trim(v_item ->> 'name_ar')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'description_en', to_jsonb(v_existing.description_en), to_jsonb(COALESCE(v_item ->> 'description_en', '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'description_ar', to_jsonb(v_existing.description_ar), to_jsonb(COALESCE(v_item ->> 'description_ar', '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'category', to_jsonb(v_existing.category), to_jsonb(v_item ->> 'category'));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'pet_types', to_jsonb(v_existing.pet_types), v_item -> 'pet_types');
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'price_kwd', to_jsonb(v_existing.price_kwd), to_jsonb(v_price));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'sale_price_kwd', to_jsonb(v_existing.sale_price_kwd), to_jsonb(v_sale_price));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'photo_prefix', to_jsonb(v_existing.photo_prefix), to_jsonb(v_photo_prefix));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'key_spec_en', to_jsonb(v_existing.key_spec_en), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'key_spec_en', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'key_spec_ar', to_jsonb(v_existing.key_spec_ar), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'key_spec_ar', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'highlights_en', to_jsonb(v_existing.highlights_en), COALESCE(v_item -> 'highlights_en', '[]'::jsonb));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'highlights_ar', to_jsonb(v_existing.highlights_ar), COALESCE(v_item -> 'highlights_ar', '[]'::jsonb));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'materials_en', to_jsonb(v_existing.materials_en), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'materials_en', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'materials_ar', to_jsonb(v_existing.materials_ar), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'materials_ar', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'care_en', to_jsonb(v_existing.care_en), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'care_en', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'care_ar', to_jsonb(v_existing.care_ar), to_jsonb(NULLIF(trim(COALESCE(v_item ->> 'care_ar', '')), '')));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'express_eligible', to_jsonb(v_existing.express_eligible), to_jsonb(COALESCE((v_item ->> 'express_eligible')::boolean, false)));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'is_subscribable', to_jsonb(v_existing.is_subscribable), to_jsonb(COALESCE((v_item ->> 'is_subscribable')::boolean, false)));
      v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'product', v_product_id, 'subscription_discount_percent', to_jsonb(v_existing.subscription_discount_percent), to_jsonb(v_sub_discount));

      UPDATE public.products
      SET
        name_en = trim(v_item ->> 'name_en'),
        name_ar = trim(v_item ->> 'name_ar'),
        description_en = COALESCE(v_item ->> 'description_en', ''),
        description_ar = COALESCE(v_item ->> 'description_ar', ''),
        category = v_item ->> 'category',
        pet_types = ARRAY(SELECT jsonb_array_elements_text(v_item -> 'pet_types')),
        price_kwd = v_price,
        sale_price_kwd = v_sale_price,
        photo_prefix = v_photo_prefix,
        key_spec_en = NULLIF(trim(COALESCE(v_item ->> 'key_spec_en', '')), ''),
        key_spec_ar = NULLIF(trim(COALESCE(v_item ->> 'key_spec_ar', '')), ''),
        highlights_en = ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'highlights_en', '[]'::jsonb))),
        highlights_ar = ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'highlights_ar', '[]'::jsonb))),
        materials_en = NULLIF(trim(COALESCE(v_item ->> 'materials_en', '')), ''),
        materials_ar = NULLIF(trim(COALESCE(v_item ->> 'materials_ar', '')), ''),
        care_en = NULLIF(trim(COALESCE(v_item ->> 'care_en', '')), ''),
        care_ar = NULLIF(trim(COALESCE(v_item ->> 'care_ar', '')), ''),
        express_eligible = COALESCE((v_item ->> 'express_eligible')::boolean, false),
        is_subscribable = COALESCE((v_item ->> 'is_subscribable')::boolean, false),
        subscription_discount_percent = v_sub_discount
      WHERE id = v_product_id;

      v_updated_products := v_updated_products + 1;
    ELSE
      IF v_mode = 'update_drafts_full' THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'reason', 'Product slug not found for draft update')
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object('slug', v_slug, 'status', 'skipped', 'variant_count', 0, 'reason', 'Draft not found')
        );
        CONTINUE;
      END IF;

      v_is_update := false;
      v_master_sku := upper(trim(COALESCE(v_item ->> 'sku', 'PWV-' || v_slug)));
      IF EXISTS (SELECT 1 FROM public.products WHERE sku = v_master_sku) THEN
        v_master_sku := left(v_master_sku, 55) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      END IF;

      INSERT INTO public.products (
        slug, name_en, name_ar, description_en, description_ar,
        category, pet_types, price_kwd, sale_price_kwd, sku, photo_prefix,
        images, animation_config, key_spec_en, key_spec_ar,
        highlights_en, highlights_ar, materials_en, materials_ar,
        care_en, care_ar, express_eligible, is_subscribable,
        subscription_discount_percent, bundle_spotlight, tags, is_active
      )
      VALUES (
        v_slug,
        trim(v_item ->> 'name_en'),
        trim(v_item ->> 'name_ar'),
        COALESCE(v_item ->> 'description_en', ''),
        COALESCE(v_item ->> 'description_ar', ''),
        v_item ->> 'category',
        ARRAY(SELECT jsonb_array_elements_text(v_item -> 'pet_types')),
        v_price,
        v_sale_price,
        v_master_sku,
        v_photo_prefix,
        '{}'::jsonb,
        v_default_anim,
        NULLIF(trim(COALESCE(v_item ->> 'key_spec_en', '')), ''),
        NULLIF(trim(COALESCE(v_item ->> 'key_spec_ar', '')), ''),
        ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'highlights_en', '[]'::jsonb))),
        ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'highlights_ar', '[]'::jsonb))),
        NULLIF(trim(COALESCE(v_item ->> 'materials_en', '')), ''),
        NULLIF(trim(COALESCE(v_item ->> 'materials_ar', '')), ''),
        NULLIF(trim(COALESCE(v_item ->> 'care_en', '')), ''),
        NULLIF(trim(COALESCE(v_item ->> 'care_ar', '')), ''),
        COALESCE((v_item ->> 'express_eligible')::boolean, false),
        COALESCE((v_item ->> 'is_subscribable')::boolean, false),
        v_sub_discount,
        COALESCE((v_item ->> 'bundle_spotlight')::boolean, false),
        ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'tags', '[]'::jsonb))),
        false
      )
      RETURNING id INTO v_product_id;

      v_changes_count := v_changes_count + public._log_import_change(
        v_batch_id, 'product', v_product_id, '__created', NULL,
        jsonb_build_object('slug', v_slug, 'sku', v_master_sku)
      );
      v_created_products := v_created_products + 1;
    END IF;

    -- Upsert / insert variants (without wiping existing rows unconditionally on draft updates)
    v_var_count := 0;
    FOR v_var IN SELECT * FROM jsonb_array_elements(v_item -> 'variants')
    LOOP
      v_var_sku := upper(trim(v_var ->> 'sku'));
      v_var_size := trim(v_var ->> 'size');
      v_var_dim := COALESCE(NULLIF(trim(COALESCE(v_var ->> 'dimension_label', '')), ''), '');
      v_var_hex := upper(COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_hex', '')), ''), '#3B2318'));
      v_var_low_stock := GREATEST(0, COALESCE((v_var ->> 'low_stock_threshold')::int, 3));
      v_var_price := CASE
        WHEN NULLIF(trim(COALESCE(v_var ->> 'price_kwd', '')), '') IS NULL THEN NULL
        ELSE round((v_var ->> 'price_kwd')::numeric, 3)
      END;
      v_var_sale := CASE
        WHEN NULLIF(trim(COALESCE(v_var ->> 'sale_price_kwd', '')), '') IS NULL THEN NULL
        ELSE round((v_var ->> 'sale_price_kwd')::numeric, 3)
      END;
      v_var_stock_input := GREATEST(0, COALESCE((v_var ->> 'stock_qty')::int, 0));

      v_existing_var := NULL;
      IF v_is_update THEN
        IF v_var_sku <> '' THEN
          SELECT * INTO v_existing_var
          FROM public.product_variants
          WHERE product_id = v_product_id AND upper(sku) = v_var_sku
          FOR UPDATE;
        END IF;
        IF v_existing_var.id IS NULL THEN
          SELECT * INTO v_existing_var
          FROM public.product_variants
          WHERE product_id = v_product_id
            AND size = v_var_size
            AND COALESCE(dimension_label, '') = v_var_dim
            AND upper(color_hex) = v_var_hex
          FOR UPDATE;
        END IF;
      END IF;

      IF v_existing_var.id IS NOT NULL THEN
        v_new_stock := CASE
          WHEN v_mode = 'update_drafts_full' AND v_stock_mode = 'add'
            THEN GREATEST(0, v_existing_var.stock_qty + v_var_stock_input)
          ELSE v_var_stock_input
        END;

        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'stock_qty', to_jsonb(v_existing_var.stock_qty), to_jsonb(v_new_stock));
        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'price_kwd', to_jsonb(v_existing_var.price_kwd), to_jsonb(v_var_price));
        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'sale_price_kwd', to_jsonb(v_existing_var.sale_price_kwd), to_jsonb(v_var_sale));
        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'low_stock_threshold', to_jsonb(v_existing_var.low_stock_threshold), to_jsonb(v_var_low_stock));
        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'color_name', to_jsonb(v_existing_var.color_name), to_jsonb(COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_name', '')), ''), 'Default')));
        v_changes_count := v_changes_count + public._log_import_change(v_batch_id, 'variant', v_existing_var.id, 'color_hex', to_jsonb(v_existing_var.color_hex), to_jsonb(v_var_hex));

        UPDATE public.product_variants
        SET
          size = v_var_size,
          dimension_label = NULLIF(v_var_dim, ''),
          length_cm = NULLIF(trim(COALESCE(v_var ->> 'length_cm', '')), '')::numeric(6,1),
          width_cm = NULLIF(trim(COALESCE(v_var ->> 'width_cm', '')), '')::numeric(6,1),
          height_cm = NULLIF(trim(COALESCE(v_var ->> 'height_cm', '')), '')::numeric(6,1),
          color_name = COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_name', '')), ''), 'Default'),
          color_hex = v_var_hex,
          stock_qty = v_new_stock,
          price_kwd = v_var_price,
          sale_price_kwd = v_var_sale,
          low_stock_threshold = v_var_low_stock
        WHERE id = v_existing_var.id;

        v_updated_variants := v_updated_variants + 1;
      ELSE
        INSERT INTO public.product_variants (
          product_id, size, dimension_label, length_cm, width_cm, height_cm,
          color_name, color_hex, stock_qty, sku, price_kwd, sale_price_kwd, low_stock_threshold
        )
        VALUES (
          v_product_id,
          v_var_size,
          NULLIF(v_var_dim, ''),
          NULLIF(trim(COALESCE(v_var ->> 'length_cm', '')), '')::numeric(6,1),
          NULLIF(trim(COALESCE(v_var ->> 'width_cm', '')), '')::numeric(6,1),
          NULLIF(trim(COALESCE(v_var ->> 'height_cm', '')), '')::numeric(6,1),
          COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_name', '')), ''), 'Default'),
          v_var_hex,
          v_var_stock_input,
          v_var_sku,
          v_var_price,
          v_var_sale,
          v_var_low_stock
        )
        RETURNING id INTO v_variant_id;

        v_changes_count := v_changes_count + public._log_import_change(
          v_batch_id, 'variant', v_variant_id, '__created', NULL,
          jsonb_build_object('sku', v_var_sku, 'product_id', v_product_id)
        );
        v_created_variants := v_created_variants + 1;
      END IF;

      v_var_count := v_var_count + 1;
    END LOOP;

    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'slug', v_slug,
        'status', CASE WHEN v_is_update THEN 'updated' ELSE 'created' END,
        'variant_count', v_var_count,
        'reason', NULL
      )
    );
  END LOOP;

  UPDATE public.import_batches
  SET summary = jsonb_build_object(
    'created_products', v_created_products,
    'updated_products', v_updated_products,
    'created_variants', v_created_variants,
    'updated_variants', v_updated_variants,
    'skipped_count', jsonb_array_length(v_skipped_slugs),
    'conflict_count', jsonb_array_length(v_conflicts),
    'changes_count', v_changes_count
  )
  WHERE id = v_batch_id;

  RETURN jsonb_build_object(
    'batch_id', v_batch_id,
    'created_products', v_created_products,
    'updated_products', v_updated_products,
    'created_variants', v_created_variants,
    'updated_variants', v_updated_variants,
    'skipped_slugs', v_skipped_slugs,
    'conflicts', v_conflicts,
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_bulk_import_products(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_import_products(jsonb) TO authenticated;

-- ============================================================================
-- 5. SECURITY DEFINER RPC: admin_undo_import_batch(p_batch_id uuid)
--    Safely restores fields ONLY where current DB value == logged new_value.
--    Removes created drafts ONLY when inactive and unreferenced by any order.
--    Logs undo as a new batch in import_batches.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_undo_import_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.import_batches%ROWTYPE;
  v_undo_batch_id uuid;
  v_change public.import_changes%ROWTYPE;
  v_prod public.products%ROWTYPE;
  v_var public.product_variants%ROWTYPE;
  v_cur_json jsonb;
  v_matches boolean;
  v_restored int := 0;
  v_deleted_drafts int := 0;
  v_skipped_count int := 0;
  v_skipped_details jsonb := '[]'::jsonb;
  v_has_orders boolean;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_batch
  FROM public.import_batches
  WHERE id = p_batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import batch % not found', p_batch_id USING ERRCODE = '22023';
  END IF;

  IF v_batch.mode = 'undo' THEN
    RAISE EXCEPTION 'Undo batches cannot themselves be undone directly' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.import_batches (admin_user_id, mode, file_name, summary)
  VALUES (auth.uid(), 'undo', 'undo:' || COALESCE(v_batch.file_name, v_batch.id::text), '{}'::jsonb)
  RETURNING id INTO v_undo_batch_id;

  FOR v_change IN
    SELECT *
    FROM public.import_changes
    WHERE batch_id = p_batch_id
    ORDER BY created_at DESC, id DESC
  LOOP
    IF v_change.entity = 'product' THEN
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = v_change.entity_id
      FOR UPDATE;

      IF NOT FOUND THEN
        v_skipped_count := v_skipped_count + 1;
        v_skipped_details := v_skipped_details || jsonb_build_array(
          jsonb_build_object('entity', 'product', 'entity_id', v_change.entity_id, 'field', v_change.field, 'reason', 'Product no longer exists')
        );
        CONTINUE;
      END IF;

      IF v_change.field = '__created' THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.orders o, jsonb_array_elements(o.items) elem
          WHERE elem ->> 'product_id' = v_prod.id::text
        ) INTO v_has_orders;

        IF v_prod.is_active = true OR v_has_orders THEN
          v_skipped_count := v_skipped_count + 1;
          v_skipped_details := v_skipped_details || jsonb_build_array(
            jsonb_build_object(
              'entity', 'product',
              'entity_id', v_prod.id,
              'field', '__created',
              'reason', CASE WHEN v_prod.is_active THEN 'Draft has been published live' ELSE 'Product is referenced by orders' END
            )
          );
          CONTINUE;
        END IF;

        INSERT INTO public.import_changes (batch_id, entity, entity_id, field, old_value, new_value)
        VALUES (v_undo_batch_id, 'product', v_prod.id, '__deleted_draft', to_jsonb(v_prod.slug), NULL);

        DELETE FROM public.products WHERE id = v_prod.id;
        v_deleted_drafts := v_deleted_drafts + 1;
        CONTINUE;
      END IF;

      v_cur_json := CASE v_change.field
        WHEN 'name_en' THEN to_jsonb(v_prod.name_en)
        WHEN 'name_ar' THEN to_jsonb(v_prod.name_ar)
        WHEN 'description_en' THEN to_jsonb(v_prod.description_en)
        WHEN 'description_ar' THEN to_jsonb(v_prod.description_ar)
        WHEN 'category' THEN to_jsonb(v_prod.category)
        WHEN 'pet_types' THEN to_jsonb(v_prod.pet_types)
        WHEN 'price_kwd' THEN to_jsonb(v_prod.price_kwd)
        WHEN 'sale_price_kwd' THEN to_jsonb(v_prod.sale_price_kwd)
        WHEN 'photo_prefix' THEN to_jsonb(v_prod.photo_prefix)
        WHEN 'key_spec_en' THEN to_jsonb(v_prod.key_spec_en)
        WHEN 'key_spec_ar' THEN to_jsonb(v_prod.key_spec_ar)
        WHEN 'highlights_en' THEN to_jsonb(v_prod.highlights_en)
        WHEN 'highlights_ar' THEN to_jsonb(v_prod.highlights_ar)
        WHEN 'materials_en' THEN to_jsonb(v_prod.materials_en)
        WHEN 'materials_ar' THEN to_jsonb(v_prod.materials_ar)
        WHEN 'care_en' THEN to_jsonb(v_prod.care_en)
        WHEN 'care_ar' THEN to_jsonb(v_prod.care_ar)
        WHEN 'express_eligible' THEN to_jsonb(v_prod.express_eligible)
        WHEN 'is_subscribable' THEN to_jsonb(v_prod.is_subscribable)
        WHEN 'subscription_discount_percent' THEN to_jsonb(v_prod.subscription_discount_percent)
        ELSE NULL
      END;

      IF (v_change.new_value IS NULL OR jsonb_typeof(v_change.new_value) = 'null') THEN
        v_matches := (v_cur_json IS NULL OR jsonb_typeof(v_cur_json) = 'null');
      ELSE
        v_matches := (v_cur_json = v_change.new_value);
      END IF;

      IF NOT v_matches THEN
        v_skipped_count := v_skipped_count + 1;
        v_skipped_details := v_skipped_details || jsonb_build_array(
          jsonb_build_object('entity', 'product', 'entity_id', v_prod.id, 'field', v_change.field, 'reason', 'Modified since import batch')
        );
        CONTINUE;
      END IF;

      CASE v_change.field
        WHEN 'name_en' THEN UPDATE public.products SET name_en = COALESCE(v_change.old_value #>> '{}', name_en) WHERE id = v_prod.id;
        WHEN 'name_ar' THEN UPDATE public.products SET name_ar = COALESCE(v_change.old_value #>> '{}', name_ar) WHERE id = v_prod.id;
        WHEN 'description_en' THEN UPDATE public.products SET description_en = COALESCE(v_change.old_value #>> '{}', '') WHERE id = v_prod.id;
        WHEN 'description_ar' THEN UPDATE public.products SET description_ar = COALESCE(v_change.old_value #>> '{}', '') WHERE id = v_prod.id;
        WHEN 'category' THEN UPDATE public.products SET category = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'pet_types' THEN UPDATE public.products SET pet_types = ARRAY(SELECT jsonb_array_elements_text(v_change.old_value)) WHERE id = v_prod.id;
        WHEN 'price_kwd' THEN UPDATE public.products SET price_kwd = (v_change.old_value #>> '{}')::numeric(10,3) WHERE id = v_prod.id;
        WHEN 'sale_price_kwd' THEN UPDATE public.products SET sale_price_kwd = CASE WHEN v_change.old_value IS NULL OR jsonb_typeof(v_change.old_value) = 'null' THEN NULL ELSE (v_change.old_value #>> '{}')::numeric(10,3) END WHERE id = v_prod.id;
        WHEN 'photo_prefix' THEN UPDATE public.products SET photo_prefix = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'key_spec_en' THEN UPDATE public.products SET key_spec_en = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'key_spec_ar' THEN UPDATE public.products SET key_spec_ar = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'highlights_en' THEN UPDATE public.products SET highlights_en = ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_change.old_value, '[]'::jsonb))) WHERE id = v_prod.id;
        WHEN 'highlights_ar' THEN UPDATE public.products SET highlights_ar = ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_change.old_value, '[]'::jsonb))) WHERE id = v_prod.id;
        WHEN 'materials_en' THEN UPDATE public.products SET materials_en = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'materials_ar' THEN UPDATE public.products SET materials_ar = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'care_en' THEN UPDATE public.products SET care_en = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'care_ar' THEN UPDATE public.products SET care_ar = v_change.old_value #>> '{}' WHERE id = v_prod.id;
        WHEN 'express_eligible' THEN UPDATE public.products SET express_eligible = (v_change.old_value #>> '{}')::boolean WHERE id = v_prod.id;
        WHEN 'is_subscribable' THEN UPDATE public.products SET is_subscribable = (v_change.old_value #>> '{}')::boolean WHERE id = v_prod.id;
        WHEN 'subscription_discount_percent' THEN UPDATE public.products SET subscription_discount_percent = CASE WHEN v_change.old_value IS NULL OR jsonb_typeof(v_change.old_value) = 'null' THEN NULL ELSE (v_change.old_value #>> '{}')::numeric(4,1) END WHERE id = v_prod.id;
        ELSE
          v_skipped_count := v_skipped_count + 1;
          CONTINUE;
      END CASE;

      INSERT INTO public.import_changes (batch_id, entity, entity_id, field, old_value, new_value)
      VALUES (v_undo_batch_id, 'product', v_prod.id, v_change.field, v_change.new_value, v_change.old_value);
      v_restored := v_restored + 1;

    ELSIF v_change.entity = 'variant' THEN
      SELECT * INTO v_var
      FROM public.product_variants
      WHERE id = v_change.entity_id
      FOR UPDATE;

      IF NOT FOUND THEN
        -- Variant may already have been cascade-deleted with its draft product
        IF v_change.field <> '__created' THEN
          v_skipped_count := v_skipped_count + 1;
          v_skipped_details := v_skipped_details || jsonb_build_array(
            jsonb_build_object('entity', 'variant', 'entity_id', v_change.entity_id, 'field', v_change.field, 'reason', 'Variant no longer exists')
          );
        END IF;
        CONTINUE;
      END IF;

      IF v_change.field = '__created' THEN
        SELECT * INTO v_prod FROM public.products WHERE id = v_var.product_id;
        SELECT EXISTS (
          SELECT 1
          FROM public.orders o, jsonb_array_elements(o.items) elem
          WHERE elem ->> 'variant_id' = v_var.id::text
        ) INTO v_has_orders;

        IF (v_prod.is_active = true) OR v_has_orders THEN
          v_skipped_count := v_skipped_count + 1;
          v_skipped_details := v_skipped_details || jsonb_build_array(
            jsonb_build_object('entity', 'variant', 'entity_id', v_var.id, 'field', '__created', 'reason', 'Parent product is active or variant has orders')
          );
          CONTINUE;
        END IF;

        DELETE FROM public.product_variants WHERE id = v_var.id;
        v_restored := v_restored + 1;
        CONTINUE;
      END IF;

      v_cur_json := CASE v_change.field
        WHEN 'stock_qty' THEN to_jsonb(v_var.stock_qty)
        WHEN 'price_kwd' THEN to_jsonb(v_var.price_kwd)
        WHEN 'sale_price_kwd' THEN to_jsonb(v_var.sale_price_kwd)
        WHEN 'low_stock_threshold' THEN to_jsonb(v_var.low_stock_threshold)
        WHEN 'color_name' THEN to_jsonb(v_var.color_name)
        WHEN 'color_hex' THEN to_jsonb(v_var.color_hex)
        ELSE NULL
      END;

      IF (v_change.new_value IS NULL OR jsonb_typeof(v_change.new_value) = 'null') THEN
        v_matches := (v_cur_json IS NULL OR jsonb_typeof(v_cur_json) = 'null');
      ELSE
        v_matches := (v_cur_json = v_change.new_value);
      END IF;

      IF NOT v_matches THEN
        v_skipped_count := v_skipped_count + 1;
        v_skipped_details := v_skipped_details || jsonb_build_array(
          jsonb_build_object('entity', 'variant', 'entity_id', v_var.id, 'field', v_change.field, 'reason', 'Modified since import batch')
        );
        CONTINUE;
      END IF;

      CASE v_change.field
        WHEN 'stock_qty' THEN UPDATE public.product_variants SET stock_qty = (v_change.old_value #>> '{}')::int WHERE id = v_var.id;
        WHEN 'price_kwd' THEN UPDATE public.product_variants SET price_kwd = CASE WHEN v_change.old_value IS NULL OR jsonb_typeof(v_change.old_value) = 'null' THEN NULL ELSE (v_change.old_value #>> '{}')::numeric(10,3) END WHERE id = v_var.id;
        WHEN 'sale_price_kwd' THEN UPDATE public.product_variants SET sale_price_kwd = CASE WHEN v_change.old_value IS NULL OR jsonb_typeof(v_change.old_value) = 'null' THEN NULL ELSE (v_change.old_value #>> '{}')::numeric(10,3) END WHERE id = v_var.id;
        WHEN 'low_stock_threshold' THEN UPDATE public.product_variants SET low_stock_threshold = (v_change.old_value #>> '{}')::int WHERE id = v_var.id;
        WHEN 'color_name' THEN UPDATE public.product_variants SET color_name = COALESCE(v_change.old_value #>> '{}', color_name) WHERE id = v_var.id;
        WHEN 'color_hex' THEN UPDATE public.product_variants SET color_hex = COALESCE(v_change.old_value #>> '{}', color_hex) WHERE id = v_var.id;
        ELSE
          v_skipped_count := v_skipped_count + 1;
          CONTINUE;
      END CASE;

      INSERT INTO public.import_changes (batch_id, entity, entity_id, field, old_value, new_value)
      VALUES (v_undo_batch_id, 'variant', v_var.id, v_change.field, v_change.new_value, v_change.old_value);
      v_restored := v_restored + 1;
    END IF;
  END LOOP;

  UPDATE public.import_batches
  SET summary = jsonb_build_object(
    'undone_batch_id', p_batch_id,
    'restored_count', v_restored,
    'deleted_drafts_count', v_deleted_drafts,
    'skipped_count', v_skipped_count
  )
  WHERE id = v_undo_batch_id;

  RETURN jsonb_build_object(
    'ok', true,
    'undo_batch_id', v_undo_batch_id,
    'restored_count', v_restored,
    'deleted_drafts_count', v_deleted_drafts,
    'skipped_count', v_skipped_count,
    'skipped_details', v_skipped_details
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_undo_import_batch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_undo_import_batch(uuid) TO authenticated;
