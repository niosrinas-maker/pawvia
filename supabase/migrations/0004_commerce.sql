-- Pawvia Phase 4A Commerce Engine (Idempotent)
-- Paste into Supabase SQL Editor after 0001, 0002, and 0003.

-- ============================================================================
-- 1. Sequence & Store Credit Ledger (for checkout credit usage & Phase 4B)
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START 1001;

CREATE TABLE IF NOT EXISTS public.store_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_kwd numeric(10,3) NOT NULL,
  reason text NOT NULL,
  reference_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_credit_user_id
  ON public.store_credit_ledger (user_id, created_at DESC);

ALTER TABLE public.store_credit_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_credit_owner_read" ON public.store_credit_ledger;
CREATE POLICY "store_credit_owner_read"
  ON public.store_credit_ledger FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "store_credit_admin_read" ON public.store_credit_ledger;
CREATE POLICY "store_credit_admin_read"
  ON public.store_credit_ledger FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 2. Coupon Validation RPC (Safe, no direct coupons table exposure)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_code text,
  p_subtotal numeric,
  p_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.coupons%ROWTYPE;
  v_clean_code text := upper(trim(COALESCE(p_code, '')));
  v_subtotal numeric(10,3) := GREATEST(0, round(COALESCE(p_subtotal, 0)::numeric, 3));
  v_discount numeric(10,3) := 0;
  v_customer_uses int := 0;
  v_uid uuid := auth.uid();
  v_clean_phone text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
BEGIN
  IF v_clean_code = '' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'empty_code', 'discount_kwd', 0);
  END IF;

  SELECT * INTO v_coupon
  FROM public.coupons
  WHERE upper(code) = v_clean_code
  LIMIT 1;

  IF NOT FOUND OR NOT v_coupon.is_active THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found', 'discount_kwd', 0);
  END IF;

  IF v_coupon.starts_at IS NOT NULL AND now() < v_coupon.starts_at THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_started', 'discount_kwd', 0);
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND now() > v_coupon.expires_at THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired', 'discount_kwd', 0);
  END IF;

  IF v_subtotal < v_coupon.min_order_kwd THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'min_order',
      'min_order_kwd', v_coupon.min_order_kwd,
      'discount_kwd', 0
    );
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.uses_count >= v_coupon.max_uses THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'max_uses_reached', 'discount_kwd', 0);
  END IF;

  IF v_coupon.per_customer_limit IS NOT NULL THEN
    SELECT COUNT(*)::int INTO v_customer_uses
    FROM public.orders o
    WHERE upper(COALESCE(o.coupon_code, '')) = v_clean_code
      AND o.status <> 'cancelled'
      AND (
        (v_uid IS NOT NULL AND o.user_id = v_uid)
        OR (v_clean_phone <> '' AND regexp_replace(o.phone, '\D', '', 'g') = v_clean_phone)
      );

    IF v_customer_uses >= v_coupon.per_customer_limit THEN
      RETURN jsonb_build_object('valid', false, 'reason', 'customer_limit_reached', 'discount_kwd', 0);
    END IF;
  END IF;

  IF v_coupon.type = 'percent' THEN
    v_discount := round((v_subtotal * v_coupon.value / 100.0)::numeric, 3);
  ELSE
    v_discount := round(v_coupon.value::numeric, 3);
  END IF;

  v_discount := LEAST(v_subtotal, GREATEST(0, v_discount));

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_coupon.code,
    'type', v_coupon.type,
    'value', v_coupon.value,
    'min_order_kwd', v_coupon.min_order_kwd,
    'discount_kwd', v_discount
  );
END;
$$;

-- ============================================================================
-- 3. Authoritative Order Creation RPC (SECURITY DEFINER)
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
  v_delivery_type text := COALESCE(NULLIF(trim(payload ->> 'delivery_type'), ''), 'standard');
  v_payment_method text := COALESCE(NULLIF(trim(payload ->> 'payment_method'), ''), 'cod');
  v_coupon_code text := NULLIF(upper(trim(COALESCE(payload ->> 'coupon_code', ''))), '');
  v_coupon_res jsonb;
  v_phone text := trim(COALESCE(payload ->> 'phone', ''));
  v_customer_name text := trim(COALESCE(payload ->> 'customer_name', ''));
  v_governorate text := trim(COALESCE(payload ->> 'governorate', ''));
  v_area text := trim(COALESCE(payload ->> 'area', ''));
  v_block text := trim(COALESCE(payload ->> 'block', ''));
  v_street text := trim(COALESCE(payload ->> 'street', ''));
  v_house text := trim(COALESCE(payload ->> 'house_building', ''));
  v_main_img text;
  v_pair_idx int;
  v_partner_id uuid;
  v_partner_price numeric(10,3);
  v_pair_discount numeric(10,3);
  -- Temporary arrays for bundle matching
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

  IF v_customer_name = '' OR v_phone = '' OR v_governorate = '' OR v_area = '' OR v_block = '' OR v_street = '' OR v_house = '' THEN
    RAISE EXCEPTION 'Missing required Kuwait delivery fields' USING ERRCODE = '22023';
  END IF;

  IF v_payment_method NOT IN ('knet', 'apple_pay', 'card', 'cod', 'whatsapp') THEN
    RAISE EXCEPTION 'Invalid payment method' USING ERRCODE = '22023';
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

    -- Decrement stock atomically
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

    -- Track product quantities & bundle rules for matched-pair bundle discount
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

  -- 2. Mirror bundle rule: one matched pair (one unit of product + one unit of bundle_with partner)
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

  v_net_merch := GREATEST(0, v_subtotal - v_bundle_discount);

  -- 3. Validate & apply coupon
  IF v_coupon_code IS NOT NULL THEN
    v_coupon_res := public.validate_coupon(v_coupon_code, v_net_merch, v_phone);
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

  v_total_discount := LEAST(v_subtotal, v_bundle_discount + v_coupon_discount);
  v_net_merch := GREATEST(0, v_subtotal - v_total_discount);

  -- 4. Delivery fee rules (Express 2.500 KWD; Standard/Scheduled free >= 15.000 KWD else 1.500 KWD)
  IF v_delivery_type = 'express' THEN
    v_delivery_fee := 2.500;
  ELSIF v_net_merch >= 15.000 THEN
    v_delivery_fee := 0.000;
  ELSE
    v_delivery_fee := 1.500;
  END IF;

  -- 5. Store credit redemption (authenticated users only)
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

  v_order_number :=
    'PV-' ||
    to_char(now() AT TIME ZONE 'Asia/Kuwait', 'YYYYMMDD') ||
    '-' ||
    lpad((nextval('public.order_number_seq') % 10000)::text, 4, '0');

  INSERT INTO public.orders (
    order_number,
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
    'pending',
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
    'subtotal_kwd', v_subtotal,
    'bundle_discount_kwd', v_bundle_discount,
    'coupon_discount_kwd', v_coupon_discount,
    'discount_kwd', v_total_discount,
    'delivery_fee_kwd', v_delivery_fee,
    'credit_used_kwd', v_credit_used,
    'total_kwd', v_total,
    'payment_method', v_payment_method,
    'payment_status', 'pending',
    'status', 'pending'
  );
END;
$$;

-- ============================================================================
-- 4. Order Lookup RPCs (Buyer & Guest)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.my_orders()
RETURNS SETOF public.orders
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT *
  FROM public.orders
  WHERE auth.uid() IS NOT NULL AND user_id = auth.uid()
  ORDER BY created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_order_public(
  p_order_number text,
  p_phone text
)
RETURNS public.orders
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_clean_phone text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 8);
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE order_number = trim(COALESCE(p_order_number, ''))
    AND (
      (auth.uid() IS NOT NULL AND user_id = auth.uid())
      OR (v_clean_phone <> '' AND right(regexp_replace(phone, '\D', '', 'g'), 8) = v_clean_phone)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_coupon(text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon(text, numeric, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.create_order(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_order(jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.my_orders() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_orders() TO authenticated;

REVOKE ALL ON FUNCTION public.get_order_public(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_public(text, text) TO anon, authenticated;
