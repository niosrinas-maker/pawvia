-- Pawvia Admin Bulk CSV Product Import RPC (Idempotent)
-- Migration 0015: Safe to run repeatedly in the Supabase SQL Editor after 0001-0014.

-- ============================================================================
-- 1. Ensure products.images defaults cleanly to '{}' for imported photo-less drafts
-- ============================================================================

ALTER TABLE public.products
  ALTER COLUMN images SET DEFAULT '{}'::jsonb;

-- ============================================================================
-- 2. SECURITY DEFINER RPC: admin_bulk_import_products(payload jsonb)
--    Single atomic transaction: all non-skipped products & variants succeed or none do.
--    Uses caller's Supabase session + is_admin() (no service_role bypass).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_bulk_import_products(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_update_drafts boolean := COALESCE((payload ->> 'update_existing_drafts')::boolean, false);
  v_products jsonb := COALESCE(payload -> 'products', '[]'::jsonb);
  v_item jsonb;
  v_var jsonb;
  v_slug text;
  v_existing public.products%ROWTYPE;
  v_product_id uuid;
  v_price numeric(10,3);
  v_sale_price numeric(10,3);
  v_sub_discount numeric(4,1);
  v_master_sku text;
  v_created_products int := 0;
  v_updated_products int := 0;
  v_created_variants int := 0;
  v_var_count int := 0;
  v_is_update boolean := false;
  v_skipped_slugs jsonb := '[]'::jsonb;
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

  IF jsonb_typeof(v_products) <> 'array' THEN
    RAISE EXCEPTION 'payload.products must be an array' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_products)
  LOOP
    v_slug := lower(trim(COALESCE(v_item ->> 'slug', '')));
    IF v_slug = '' OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION 'Invalid product slug: %', COALESCE(v_item ->> 'slug', '') USING ERRCODE = '22023';
    END IF;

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

    IF jsonb_typeof(COALESCE(v_item -> 'variants', '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(COALESCE(v_item -> 'variants', '[]'::jsonb)) = 0 THEN
      RAISE EXCEPTION 'Product % must include at least one variant', v_slug USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_existing
    FROM public.products
    WHERE slug = v_slug
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing.is_active = true THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'reason', 'Existing live product (is_active = true) is never overwritten'
          )
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'status', 'skipped',
            'variant_count', 0,
            'reason', 'Existing live product is never overwritten'
          )
        );
        CONTINUE;
      END IF;

      IF NOT v_update_drafts THEN
        v_skipped_slugs := v_skipped_slugs || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'reason', 'Existing draft slug skipped (enable "Update existing DRAFT products" to update)'
          )
        );
        v_results := v_results || jsonb_build_array(
          jsonb_build_object(
            'slug', v_slug,
            'status', 'skipped',
            'variant_count', 0,
            'reason', 'Existing draft slug skipped'
          )
        );
        CONTINUE;
      END IF;

      -- Update existing draft only (never modifies images, model_3d_url, animation_config, or is_active)
      v_is_update := true;
      v_product_id := v_existing.id;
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
        subscription_discount_percent = v_sub_discount,
        bundle_spotlight = COALESCE((v_item ->> 'bundle_spotlight')::boolean, false),
        tags = ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_item -> 'tags', '[]'::jsonb)))
      WHERE id = v_product_id;

      DELETE FROM public.product_variants WHERE product_id = v_product_id;
      v_updated_products := v_updated_products + 1;
    ELSE
      v_is_update := false;
      v_master_sku := upper(trim(COALESCE(v_item ->> 'sku', 'PWV-' || v_slug)));
      IF EXISTS (SELECT 1 FROM public.products WHERE sku = v_master_sku) THEN
        v_master_sku := left(v_master_sku, 55) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      END IF;

      INSERT INTO public.products (
        slug,
        name_en,
        name_ar,
        description_en,
        description_ar,
        category,
        pet_types,
        price_kwd,
        sale_price_kwd,
        sku,
        images,
        animation_config,
        key_spec_en,
        key_spec_ar,
        highlights_en,
        highlights_ar,
        materials_en,
        materials_ar,
        care_en,
        care_ar,
        express_eligible,
        is_subscribable,
        subscription_discount_percent,
        bundle_spotlight,
        tags,
        is_active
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

      v_created_products := v_created_products + 1;
    END IF;

    v_var_count := 0;
    FOR v_var IN SELECT * FROM jsonb_array_elements(v_item -> 'variants')
    LOOP
      INSERT INTO public.product_variants (
        product_id,
        size,
        dimension_label,
        length_cm,
        width_cm,
        height_cm,
        color_name,
        color_hex,
        stock_qty,
        sku,
        price_kwd,
        sale_price_kwd,
        low_stock_threshold
      )
      VALUES (
        v_product_id,
        trim(v_var ->> 'size'),
        NULLIF(trim(COALESCE(v_var ->> 'dimension_label', '')), ''),
        NULLIF(trim(COALESCE(v_var ->> 'length_cm', '')), '')::numeric(6,1),
        NULLIF(trim(COALESCE(v_var ->> 'width_cm', '')), '')::numeric(6,1),
        NULLIF(trim(COALESCE(v_var ->> 'height_cm', '')), '')::numeric(6,1),
        COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_name', '')), ''), 'Default'),
        upper(COALESCE(NULLIF(trim(COALESCE(v_var ->> 'color_hex', '')), ''), '#3B2318')),
        GREATEST(0, COALESCE((v_var ->> 'stock_qty')::int, 0)),
        upper(trim(v_var ->> 'sku')),
        CASE
          WHEN NULLIF(trim(COALESCE(v_var ->> 'price_kwd', '')), '') IS NULL THEN NULL
          ELSE round((v_var ->> 'price_kwd')::numeric, 3)
        END,
        CASE
          WHEN NULLIF(trim(COALESCE(v_var ->> 'sale_price_kwd', '')), '') IS NULL THEN NULL
          ELSE round((v_var ->> 'sale_price_kwd')::numeric, 3)
        END,
        GREATEST(0, COALESCE((v_var ->> 'low_stock_threshold')::int, 3))
      );

      v_var_count := v_var_count + 1;
      v_created_variants := v_created_variants + 1;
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

  RETURN jsonb_build_object(
    'created_products', v_created_products,
    'updated_products', v_updated_products,
    'created_variants', v_created_variants,
    'skipped_slugs', v_skipped_slugs,
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_bulk_import_products(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_bulk_import_products(jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_bulk_import_products(jsonb) TO authenticated;
