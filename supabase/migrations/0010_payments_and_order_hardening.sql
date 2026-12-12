-- Pawvia Go-Live Payments & Order-Flow Hardening (Idempotent)
-- Paste into Supabase SQL Editor after migrations 0001-0009.

-- ============================================================================
-- 1. Orders Hardening: awaiting_payment hold, expires_at, public_token, unique gateway_ref
-- ============================================================================

DO $$
DECLARE
  v_con_name text;
BEGIN
  FOR v_con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'orders'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%out_for_delivery%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_con_name);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('awaiting_payment', 'pending', 'packed', 'out_for_delivery', 'delivered', 'cancelled'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS public_token text NULL;

UPDATE public.orders
SET public_token = encode(gen_random_bytes(24), 'hex')
WHERE public_token IS NULL;

ALTER TABLE public.orders
  ALTER COLUMN public_token SET DEFAULT encode(gen_random_bytes(24), 'hex');

ALTER TABLE public.orders
  ALTER COLUMN public_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_gateway_ref_unique
  ON public.orders (gateway_ref)
  WHERE gateway_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_awaiting_expiry
  ON public.orders (status, expires_at)
  WHERE status = 'awaiting_payment';

-- ============================================================================
-- 2. Admin-only payment_events audit table (stores raw gateway webhooks)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_type text NOT NULL,
  order_number text NULL,
  gateway_ref text NULL,
  status text NOT NULL CHECK (status IN ('accepted', 'rejected', 'duplicate', 'error')),
  reason text NULL,
  amount_kwd numeric(10,3) NULL,
  currency text NULL,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_events_order_number
  ON public.payment_events (order_number, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_unique_accepted_ref
  ON public.payment_events (gateway_ref)
  WHERE status = 'accepted' AND gateway_ref IS NOT NULL;

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payment_events_admin_only" ON public.payment_events;
CREATE POLICY "payment_events_admin_only"
  ON public.payment_events FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 3. Coupon Hardening Columns: stackable & max_discount_kwd
-- ============================================================================

ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS stackable boolean NOT NULL DEFAULT false;

ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS max_discount_kwd numeric(10,3) NULL
  CHECK (max_discount_kwd IS NULL OR max_discount_kwd >= 0);

UPDATE public.coupons
SET stackable = false
WHERE upper(code) = 'PAWVIAVIP';

-- ============================================================================
-- 4. RPC Rate-Limiting Helper (per IP & per phone/order)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  hits int NOT NULL DEFAULT 1,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key text,
  p_max_hits int,
  p_window_seconds int
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hits int;
  v_started timestamptz;
BEGIN
  IF p_key IS NULL OR trim(p_key) = '' THEN
    RETURN true;
  END IF;

  INSERT INTO public.rate_limit_buckets (bucket_key, hits, window_started_at)
  VALUES (p_key, 1, now())
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hits = CASE
      WHEN public.rate_limit_buckets.window_started_at + make_interval(secs => p_window_seconds) <= now()
        THEN 1
      ELSE public.rate_limit_buckets.hits + 1
    END,
    window_started_at = CASE
      WHEN public.rate_limit_buckets.window_started_at + make_interval(secs => p_window_seconds) <= now()
        THEN now()
      ELSE public.rate_limit_buckets.window_started_at
    END
  RETURNING hits, window_started_at INTO v_hits, v_started;

  RETURN v_hits <= p_max_hits;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(text, int, int) FROM PUBLIC;

-- ============================================================================
-- 5. First-Time COD Helper
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_first_time_cod(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.payment_method = 'cod'
      AND o.status <> 'cancelled'
      AND right(regexp_replace(COALESCE(o.phone, ''), '\D', '', 'g'), 8) =
          right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 8)
  );
$$;

REVOKE ALL ON FUNCTION public.is_first_time_cod(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_first_time_cod(text) TO anon, authenticated;

-- ============================================================================
-- 6. Hardened validate_coupon RPC (rate-limited, normalized phone + user_id, stackable, caps)
-- ============================================================================

DROP FUNCTION IF EXISTS public.validate_coupon(text, numeric, text);

CREATE OR REPLACE FUNCTION public.validate_coupon(
  p_code text,
  p_subtotal numeric,
  p_phone text DEFAULT NULL,
  p_has_bundle boolean DEFAULT false,
  p_bundle_discount numeric DEFAULT 0,
  p_client_ip text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.coupons%ROWTYPE;
  v_clean_code text := upper(trim(COALESCE(p_code, '')));
  v_subtotal numeric(10,3) := GREATEST(0, round(COALESCE(p_subtotal, 0)::numeric, 3));
  v_bundle_discount numeric(10,3) := GREATEST(0, round(COALESCE(p_bundle_discount, 0)::numeric, 3));
  v_gross_subtotal numeric(10,3) := v_subtotal + v_bundle_discount;
  v_max_global_discount numeric(10,3) := round((v_gross_subtotal * 0.35)::numeric, 3);
  v_remaining_global_cap numeric(10,3);
  v_discount numeric(10,3) := 0;
  v_customer_uses int := 0;
  v_uid uuid := auth.uid();
  v_clean_phone text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 8);
  v_ip text := NULLIF(trim(COALESCE(p_client_ip, '')), '');
BEGIN
  IF v_ip IS NOT NULL AND NOT public.check_rate_limit('coupon:ip:' || v_ip, 30, 60) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'rate_limited', 'discount_kwd', 0);
  END IF;

  IF length(v_clean_phone) = 8 AND NOT public.check_rate_limit('coupon:phone:' || v_clean_phone, 15, 60) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'rate_limited', 'discount_kwd', 0);
  END IF;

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

  IF (p_has_bundle OR v_bundle_discount > 0) AND NOT COALESCE(v_coupon.stackable, false) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'non_stackable_with_bundle', 'discount_kwd', 0);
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
        OR (
          length(v_clean_phone) = 8
          AND right(regexp_replace(o.phone, '\D', '', 'g'), 8) = v_clean_phone
        )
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

  IF v_coupon.max_discount_kwd IS NOT NULL THEN
    v_discount := LEAST(v_discount, round(v_coupon.max_discount_kwd::numeric, 3));
  END IF;

  v_remaining_global_cap := GREATEST(0, v_max_global_discount - v_bundle_discount);
  v_discount := LEAST(v_subtotal, v_remaining_global_cap, GREATEST(0, v_discount));

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_coupon.code,
    'type', v_coupon.type,
    'value', v_coupon.value,
    'min_order_kwd', v_coupon.min_order_kwd,
    'stackable', COALESCE(v_coupon.stackable, false),
    'max_discount_kwd', v_coupon.max_discount_kwd,
    'discount_kwd', v_discount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_coupon(text, numeric, text, boolean, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon(text, numeric, text, boolean, numeric, text) TO anon, authenticated;

-- ============================================================================
-- 7. Hardened create_order RPC (stock holds, token, COD rounding, coupon caps)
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

  -- Online payments create a 15-minute stock hold; COD/WhatsApp commit immediately as pending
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

  -- 3. Validate & apply coupon (non-stackable + per-coupon max + 35% global cap)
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
-- 8. Hardened get_order_public RPC (requires order_number + public_token, rate-limited)
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_order_public(text, text);

CREATE OR REPLACE FUNCTION public.get_order_public(
  p_order_number text,
  p_token text DEFAULT NULL,
  p_client_ip text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_clean_order text := trim(COALESCE(p_order_number, ''));
  v_clean_token text := trim(COALESCE(p_token, ''));
  v_ip text := NULLIF(trim(COALESCE(p_client_ip, '')), '');
BEGIN
  IF v_ip IS NOT NULL AND NOT public.check_rate_limit('order_lookup:ip:' || v_ip, 30, 60) THEN
    RAISE EXCEPTION 'Too many order lookup attempts' USING ERRCODE = '42901';
  END IF;

  IF v_clean_order <> '' AND NOT public.check_rate_limit('order_lookup:order:' || v_clean_order, 20, 60) THEN
    RAISE EXCEPTION 'Too many order lookup attempts' USING ERRCODE = '42901';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE order_number = v_clean_order
    AND (
      (auth.uid() IS NOT NULL AND user_id = auth.uid())
      OR (v_clean_token <> '' AND public_token = v_clean_token)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.get_order_public(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_public(text, text, text) TO anon, authenticated;

-- ============================================================================
-- 9. Scheduled Stock Hold Cleanup RPC (for awaiting_payment expiry)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_expired_order_holds()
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
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(v_order.items, '[]'::jsonb))
    LOOP
      IF (v_line ->> 'variant_id') IS NOT NULL THEN
        UPDATE public.product_variants
        SET stock_qty = stock_qty + COALESCE((v_line ->> 'quantity')::int, 0)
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

REVOKE ALL ON FUNCTION public.release_expired_order_holds() FROM PUBLIC;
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
  RETURN public.release_expired_order_holds();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_release_expired_order_holds() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_release_expired_order_holds() TO authenticated;

-- Register pg_cron cleanup every 5 minutes when extension is enabled
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('pawvia-release-expired-holds');
    PERFORM cron.schedule(
      'pawvia-release-expired-holds',
      '*/5 * * * *',
      'SELECT public.release_expired_order_holds();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    -- pg_cron not enabled on this project tier; /api/cron/release-expired-holds covers it
    NULL;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_events TO authenticated;
