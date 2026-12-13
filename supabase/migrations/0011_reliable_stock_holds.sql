-- Pawvia Migration 0011: Reliable Stock-Hold Release (pg_cron + lazy availability + create_order auto-release)
-- Idempotent migration safe for PostgreSQL 15+ / Supabase (works with or without pg_cron enabled).

-- ============================================================================
-- 1. Idempotent SECURITY DEFINER release_expired_holds() (service_role / postgres only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_expired_holds()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_line jsonb;
  v_released_count int := 0;
  v_released_numbers text[] := ARRAY[]::text[];
BEGIN
  FOR v_order IN
    SELECT *
    FROM public.orders
    WHERE status = 'awaiting_payment'
      AND payment_status = 'pending'
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    ORDER BY expires_at ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(v_order.items, '[]'::jsonb))
    LOOP
      IF (v_line ->> 'variant_id') IS NOT NULL THEN
        UPDATE public.product_variants
        SET stock_qty = stock_qty + GREATEST(0, COALESCE((v_line ->> 'quantity')::int, 0))
        WHERE id = (v_line ->> 'variant_id')::uuid;
      END IF;
    END LOOP;

    IF v_order.coupon_code IS NOT NULL THEN
      UPDATE public.coupons
      SET uses_count = GREATEST(0, uses_count - 1)
      WHERE upper(code) = upper(v_order.coupon_code);
    END IF;

    IF COALESCE(v_order.credit_used_kwd, 0) > 0 AND v_order.user_id IS NOT NULL THEN
      INSERT INTO public.store_credit_ledger (user_id, amount_kwd, reason, reference_id)
      VALUES (v_order.user_id, v_order.credit_used_kwd, 'order_expired_refund', v_order.order_number);
    END IF;

    UPDATE public.orders
    SET status = 'cancelled',
        payment_status = 'failed'
    WHERE id = v_order.id;

    v_released_count := v_released_count + 1;
    v_released_numbers := array_append(v_released_numbers, v_order.order_number);
  END LOOP;

  RETURN jsonb_build_object(
    'released_count', v_released_count,
    'order_numbers', to_jsonb(v_released_numbers)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.release_expired_holds() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_expired_holds() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_holds() TO service_role;

-- Backwards-compatible delegate wrapper for 0010 callers
CREATE OR REPLACE FUNCTION public.release_expired_order_holds()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.release_expired_holds();
END;
$$;

REVOKE ALL ON FUNCTION public.release_expired_order_holds() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_expired_order_holds() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_order_holds() TO service_role;

CREATE OR REPLACE FUNCTION public.admin_release_expired_order_holds()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN public.release_expired_holds();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_release_expired_order_holds() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_release_expired_order_holds() TO authenticated;

-- ============================================================================
-- 2. Lazy Read-Only Effective Stock RPC for Storefront PDP, Catalog, and Cart
--    Ignores expired awaiting_payment holds without exposing order/PII rows.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_effective_variant_stock(
  p_variant_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  variant_id uuid,
  available_qty int
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH expired_holds AS (
    SELECT
      (line ->> 'variant_id')::uuid AS v_id,
      SUM(GREATEST(0, COALESCE((line ->> 'quantity')::int, 0)))::int AS held_qty
    FROM public.orders o,
         LATERAL jsonb_array_elements(COALESCE(o.items, '[]'::jsonb)) AS line
    WHERE o.status = 'awaiting_payment'
      AND o.payment_status = 'pending'
      AND o.expires_at IS NOT NULL
      AND o.expires_at <= now()
      AND (line ->> 'variant_id') IS NOT NULL
    GROUP BY (line ->> 'variant_id')::uuid
  )
  SELECT
    pv.id AS variant_id,
    GREATEST(0, pv.stock_qty + COALESCE(eh.held_qty, 0))::int AS available_qty
  FROM public.product_variants pv
  LEFT JOIN expired_holds eh ON eh.v_id = pv.id
  WHERE p_variant_ids IS NULL OR pv.id = ANY(p_variant_ids);
$$;

REVOKE ALL ON FUNCTION public.get_effective_variant_stock(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_effective_variant_stock(uuid[]) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. create_order: lazily release expired holds before stock locking
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_order(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_variant public.product_variants%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_qty int;
  v_unit_price numeric(10,3);
  v_line_total numeric(10,3);
  v_subtotal numeric(10,3) := 0;
  v_bundle_discount numeric(10,3) := 0;
  v_coupon_discount numeric(10,3) := 0;
  v_total_discount numeric(10,3) := 0;
  v_max_global_discount numeric(10,3) := 0;
  v_delivery_fee numeric(10,3) := 0;
  v_credit_requested numeric(10,3) := COALESCE((payload ->> 'credit_used_kwd')::numeric, 0);
  v_credit_balance numeric(10,3) := 0;
  v_credit_used numeric(10,3) := 0;
  v_total numeric(10,3) := 0;
  v_net_merch numeric(10,3) := 0;
  v_items_snapshot jsonb := '[]'::jsonb;
  v_uid uuid := auth.uid();
  v_order_id uuid;
  v_order_number text;
  v_public_token text := encode(gen_random_bytes(24), 'hex');
  v_delivery_type text := COALESCE(NULLIF(trim(payload ->> 'delivery_type'), ''), 'standard');
  v_payment_method text := COALESCE(NULLIF(trim(payload ->> 'payment_method'), ''), 'cod');
  v_initial_status text;
  v_expires_at timestamptz := NULL;
  v_coupon_code text := NULLIF(upper(trim(COALESCE(payload ->> 'coupon_code', ''))), '');
  v_coupon_res jsonb;
  v_phone text := right(regexp_replace(COALESCE(payload ->> 'phone', ''), '\D', '', 'g'), 8);
  v_customer_name text := trim(COALESCE(payload ->> 'customer_name', ''));
  v_governorate text := trim(COALESCE(payload ->> 'governorate', ''));
  v_area text := trim(COALESCE(payload ->> 'area', ''));
  v_block text := trim(COALESCE(payload ->> 'block', ''));
  v_street text := trim(COALESCE(payload ->> 'street', ''));
  v_house text := trim(COALESCE(payload ->> 'house_building', ''));
  v_client_ip text := NULLIF(trim(COALESCE(payload ->> 'client_ip', '')), '');
  v_main_img text;
  v_pair_idx int;
  v_partner_price numeric(10,3);
  v_pair_discount numeric(10,3);
  v_prod_ids uuid[] := ARRAY[]::uuid[];
  v_prod_prices numeric[] := ARRAY[]::numeric[];
  v_prod_rem int[] := ARRAY[]::int[];
  v_prod_bundles jsonb := '{}'::jsonb;
  v_prod_discounts jsonb := '{}'::jsonb;
  v_i int;
  v_j int;
  v_matched boolean;
BEGIN
  IF jsonb_typeof(payload -> 'items') <> 'array' OR jsonb_array_length(payload -> 'items') = 0 THEN
    RAISE EXCEPTION 'Cart cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF v_customer_name = '' OR length(v_phone) <> 8 OR v_governorate = '' OR v_area = '' OR v_block = '' OR v_street = '' OR v_house = '' THEN
    RAISE EXCEPTION 'Missing required Kuwait delivery fields' USING ERRCODE = '22023';
  END IF;

  IF v_payment_method NOT IN ('knet', 'apple_pay', 'card', 'cod', 'whatsapp') THEN
    RAISE EXCEPTION 'Invalid payment method' USING ERRCODE = '22023';
  END IF;

  -- Lazy release: reclaim expired awaiting_payment holds before locking variants & verifying stock
  PERFORM public.release_expired_holds();

  IF v_payment_method IN ('knet', 'apple_pay', 'card') THEN
    v_initial_status := 'awaiting_payment';
    v_expires_at := now() + interval '15 minutes';
  ELSE
    v_initial_status := 'pending';
    v_expires_at := NULL;
  END IF;

  -- 1. Lock variants, verify active/stock, compute authoritative subtotal
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload -> 'items')
  LOOP
    v_qty := COALESCE((v_item ->> 'qty')::int, 0);
    IF v_qty <= 0 OR v_qty > 50 THEN
      RAISE EXCEPTION 'Invalid item quantity' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_variant
    FROM public.product_variants
    WHERE id = (v_item ->> 'variant_id')::uuid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected variant no longer exists' USING ERRCODE = 'P0002';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_variant.product_id AND is_active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product is unavailable' USING ERRCODE = 'P0002';
    END IF;

    IF v_variant.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (%)', v_product.name_en, v_variant.size
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.product_variants
    SET stock_qty = stock_qty - v_qty
    WHERE id = v_variant.id;

    v_unit_price := COALESCE(v_product.sale_price_kwd, v_product.price_kwd);
    v_line_total := round((v_unit_price * v_qty)::numeric, 3);
    v_subtotal := v_subtotal + v_line_total;

    v_main_img := CASE
      WHEN jsonb_typeof(v_product.images -> 'main') = 'string' THEN v_product.images ->> 'main'
      WHEN jsonb_typeof(v_product.images -> 'main') = 'object' THEN v_product.images -> 'main' ->> 'url'
      ELSE ''
    END;

    v_items_snapshot := v_items_snapshot || jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'slug', v_product.slug,
      'name_en', v_product.name_en,
      'name_ar', v_product.name_ar,
      'size', v_variant.size,
      'color_name', v_variant.color_name,
      'unit_price_kwd', v_unit_price,
      'quantity', v_qty,
      'line_total_kwd', v_line_total,
      'image_url', COALESCE(v_main_img, '')
    );

    v_pair_idx := array_position(v_prod_ids, v_product.id);
    IF v_pair_idx IS NULL THEN
      v_prod_ids := array_append(v_prod_ids, v_product.id);
      v_prod_prices := array_append(v_prod_prices, v_unit_price);
      v_prod_rem := array_append(v_prod_rem, v_qty);
      v_prod_bundles := jsonb_set(v_prod_bundles, ARRAY[v_product.id::text], to_jsonb(v_product.bundle_with));
      v_prod_discounts := jsonb_set(v_prod_discounts, ARRAY[v_product.id::text], to_jsonb(v_product.bundle_discount_percent));
    ELSE
      v_prod_rem[v_pair_idx] := v_prod_rem[v_pair_idx] + v_qty;
    END IF;
  END LOOP;

  -- 2. Mirror bundle rule
  IF array_length(v_prod_ids, 1) IS NOT NULL THEN
    FOR v_i IN 1..array_length(v_prod_ids, 1)
    LOOP
      IF v_prod_rem[v_i] > 0 AND jsonb_array_length(v_prod_bundles -> (v_prod_ids[v_i]::text)) > 0 THEN
        v_matched := false;
        FOR v_j IN 1..array_length(v_prod_ids, 1)
        LOOP
          EXIT WHEN v_matched;
          IF v_i <> v_j AND v_prod_rem[v_j] > 0 THEN
            IF (v_prod_bundles -> (v_prod_ids[v_i]::text)) ? (v_prod_ids[v_j]::text) THEN
              v_partner_price := v_prod_prices[v_j];
              v_pair_discount := round(
                ((v_prod_prices[v_i] + v_partner_price) * COALESCE((v_prod_discounts ->> (v_prod_ids[v_i]::text))::numeric, 15) / 100.0)::numeric,
                3
              );
              v_bundle_discount := v_bundle_discount + v_pair_discount;
              v_prod_rem[v_i] := v_prod_rem[v_i] - 1;
              v_prod_rem[v_j] := v_prod_rem[v_j] - 1;
              v_matched := true;
            END IF;
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  v_max_global_discount := round((v_subtotal * 0.35)::numeric, 3);
  v_bundle_discount := LEAST(v_bundle_discount, v_max_global_discount);
  v_net_merch := GREATEST(0, v_subtotal - v_bundle_discount);

  -- 3. Validate & apply coupon
  IF v_coupon_code IS NOT NULL THEN
    v_coupon_res := public.validate_coupon(
      v_coupon_code,
      v_net_merch,
      v_phone,
      v_bundle_discount > 0,
      v_bundle_discount,
      v_client_ip
    );
    IF NOT COALESCE((v_coupon_res ->> 'valid')::boolean, false) THEN
      RAISE EXCEPTION 'Coupon invalid or ineligible: %', COALESCE(v_coupon_res ->> 'reason', 'invalid')
        USING ERRCODE = '22023';
    END IF;
    v_coupon_discount := COALESCE((v_coupon_res ->> 'discount_kwd')::numeric, 0);
    UPDATE public.coupons
    SET uses_count = uses_count + 1
    WHERE upper(code) = v_coupon_code;
  ELSE
    v_coupon_code := NULL;
  END IF;

  v_total_discount := LEAST(v_subtotal, v_max_global_discount, v_bundle_discount + v_coupon_discount);
  v_net_merch := GREATEST(0, v_subtotal - v_total_discount);

  -- 4. Delivery fee rules
  IF v_delivery_type = 'express' THEN
    v_delivery_fee := 2.500;
  ELSIF v_net_merch >= 15.000 THEN
    v_delivery_fee := 0.000;
  ELSE
    v_delivery_fee := 1.500;
  END IF;

  -- 5. Store credit redemption
  IF v_credit_requested > 0 THEN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Sign in required to apply store credit' USING ERRCODE = '42501';
    END IF;
    SELECT COALESCE(SUM(amount_kwd), 0)::numeric(10,3) INTO v_credit_balance
    FROM public.store_credit_ledger
    WHERE user_id = v_uid;

    v_credit_used := LEAST(
      GREATEST(0, round(v_credit_requested, 3)),
      GREATEST(0, v_credit_balance),
      v_net_merch + v_delivery_fee
    );
  END IF;

  v_total := GREATEST(0, round((v_net_merch + v_delivery_fee - v_credit_used)::numeric, 3));

  -- Round COD totals to nearest 0.005 KWD
  IF v_payment_method = 'cod' THEN
    v_total := round((round(v_total / 0.005) * 0.005)::numeric, 3);
  END IF;

  v_order_number :=
    'PV-' ||
    to_char(now() AT TIME ZONE 'Asia/Kuwait', 'YYYYMMDD') ||
    '-' ||
    lpad((nextval('public.order_number_seq') % 10000)::text, 4, '0');

  INSERT INTO public.orders (
    order_number,
    public_token,
    user_id,
    customer_name,
    phone,
    email,
    governorate,
    area,
    block,
    street,
    avenue,
    house_building,
    floor_flat,
    paci_number,
    map_lat,
    map_lng,
    delivery_type,
    delivery_slot,
    payment_method,
    payment_status,
    status,
    expires_at,
    items,
    subtotal_kwd,
    discount_kwd,
    delivery_fee_kwd,
    credit_used_kwd,
    total_kwd,
    coupon_code,
    notes
  )
  VALUES (
    v_order_number,
    v_public_token,
    v_uid,
    v_customer_name,
    v_phone,
    NULLIF(trim(COALESCE(payload ->> 'email', '')), ''),
    v_governorate,
    v_area,
    v_block,
    v_street,
    NULLIF(trim(COALESCE(payload ->> 'avenue', '')), ''),
    v_house,
    NULLIF(trim(COALESCE(payload ->> 'floor_flat', '')), ''),
    NULLIF(trim(COALESCE(payload ->> 'paci_number', '')), ''),
    (payload ->> 'map_lat')::double precision,
    (payload ->> 'map_lng')::double precision,
    v_delivery_type,
    NULLIF(trim(COALESCE(payload ->> 'delivery_slot', '')), ''),
    v_payment_method,
    'pending',
    v_initial_status,
    v_expires_at,
    v_items_snapshot,
    v_subtotal,
    v_total_discount,
    v_delivery_fee,
    v_credit_used,
    v_total,
    v_coupon_code,
    NULLIF(trim(COALESCE(payload ->> 'notes', '')), '')
  )
  RETURNING id INTO v_order_id;

  IF v_credit_used > 0 AND v_uid IS NOT NULL THEN
    INSERT INTO public.store_credit_ledger (user_id, amount_kwd, reason, reference_id)
    VALUES (v_uid, -v_credit_used, 'order_redemption', v_order_number);
  END IF;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'public_token', v_public_token,
    'expires_at', v_expires_at,
    'subtotal_kwd', v_subtotal,
    'bundle_discount_kwd', v_bundle_discount,
    'coupon_discount_kwd', v_coupon_discount,
    'discount_kwd', v_total_discount,
    'delivery_fee_kwd', v_delivery_fee,
    'credit_used_kwd', v_credit_used,
    'total_kwd', v_total,
    'payment_method', v_payment_method,
    'payment_status', 'pending',
    'status', v_initial_status
  );
END;
$$;

-- ============================================================================
-- 4. pg_cron 5-minute schedule inside guarded DO block (safe when pg_cron missing)
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pawvia-release-expired-holds') THEN
      PERFORM cron.unschedule('pawvia-release-expired-holds');
    END IF;
    PERFORM cron.schedule(
      'pawvia-release-expired-holds',
      '*/5 * * * *',
      'SELECT public.release_expired_holds();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;
