-- Pawvia V2 PDP, 360/Media Variants, Express, Subscriptions, Rewards & Breeds (Idempotent)
-- Migration 0013: Safe to re-run repeatedly in Supabase SQL Editor after 0001-0012.

-- ============================================================================
-- 1. products additions
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS highlights_en text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS highlights_ar text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS materials_en text NULL,
  ADD COLUMN IF NOT EXISTS materials_ar text NULL,
  ADD COLUMN IF NOT EXISTS care_en text NULL,
  ADD COLUMN IF NOT EXISTS care_ar text NULL,
  ADD COLUMN IF NOT EXISTS reward_points int NULL,
  ADD COLUMN IF NOT EXISTS express_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_subscribable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS subscription_discount_percent numeric(4,1) NULL,
  ADD COLUMN IF NOT EXISTS size_chart jsonb NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_subscription_discount_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_subscription_discount_check
      CHECK (
        subscription_discount_percent IS NULL
        OR (subscription_discount_percent >= 0 AND subscription_discount_percent <= 30)
      );
  END IF;
END $$;

-- ============================================================================
-- 2. product_variants additions & flexible uniqueness tuple
-- ============================================================================

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS dimension_label text NULL,
  ADD COLUMN IF NOT EXISTS length_cm numeric(6,1) NULL,
  ADD COLUMN IF NOT EXISTS width_cm numeric(6,1) NULL,
  ADD COLUMN IF NOT EXISTS height_cm numeric(6,1) NULL,
  ADD COLUMN IF NOT EXISTS price_kwd numeric(10,3) NULL,
  ADD COLUMN IF NOT EXISTS sale_price_kwd numeric(10,3) NULL,
  ADD COLUMN IF NOT EXISTS image_media_id uuid NULL REFERENCES public.product_media(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'product_variants'
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) ILIKE '%product_id%'
      AND pg_get_constraintdef(c.oid) ILIKE '%color_hex%'
  LOOP
    EXECUTE format('ALTER TABLE public.product_variants DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

DROP INDEX IF EXISTS public.idx_product_variants_unique_tuple;
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_unique_tuple
  ON public.product_variants (
    product_id,
    coalesce(size, ''),
    coalesce(dimension_label, ''),
    coalesce(color_hex, '')
  );

-- ============================================================================
-- 3. store_settings Table + Seed
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.store_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_store_settings_updated_at ON public.store_settings;
CREATE TRIGGER trg_store_settings_updated_at
  BEFORE UPDATE ON public.store_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read store settings" ON public.store_settings;
CREATE POLICY "Public can read store settings"
  ON public.store_settings
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin can manage store settings" ON public.store_settings;
CREATE POLICY "Admin can manage store settings"
  ON public.store_settings
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.store_settings (key, value)
VALUES
  ('delivery', '{"standard_fee_kwd": 1.500, "free_threshold_kwd": 15.000}'::jsonb),
  ('express', '{"enabled": false, "fee_kwd": 2.000, "cutoff_time": "17:00", "service_hours": "09:00-21:00", "area_slugs": [], "promise_minutes": null}'::jsonb),
  ('rewards', '{"enabled": false, "points_per_kwd": 1, "kwd_per_100_points": 1.000}'::jsonb),
  ('subscription', '{"enabled": false, "intervals": [2, 4, 6], "default_discount_percent": 10}'::jsonb),
  ('sizing', '{"bed_clearance_cm": 15}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- 4. breeds Table + Seed (Kuwait common dog & cat breeds; unverified typicals)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.breeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species text NOT NULL CHECK (species IN ('dog', 'cat')),
  slug text UNIQUE NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  size_class text NOT NULL,
  weight_kg_min numeric(5,2) NOT NULL,
  weight_kg_max numeric(5,2) NOT NULL,
  chest_cm_typical numeric(5,1) NOT NULL,
  back_cm_typical numeric(5,1) NOT NULL,
  neck_cm_typical numeric(5,1) NOT NULL,
  length_cm_typical numeric(5,1) NOT NULL,
  is_verified boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_breeds_species ON public.breeds (species);

ALTER TABLE public.breeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read breeds" ON public.breeds;
CREATE POLICY "Public can read breeds"
  ON public.breeds
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin can manage breeds" ON public.breeds;
CREATE POLICY "Admin can manage breeds"
  ON public.breeds
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.breeds (
  species, slug, name_en, name_ar, size_class,
  weight_kg_min, weight_kg_max,
  chest_cm_typical, back_cm_typical, neck_cm_typical, length_cm_typical,
  is_verified
)
VALUES
  ('dog', 'french-bulldog', 'French Bulldog', 'فرنش بولدوغ', 'M', 8.00, 13.00, 52.0, 35.0, 38.0, 58.0, false),
  ('dog', 'pomeranian', 'Pomeranian', 'بوميرانيان', 'XS', 1.80, 3.50, 32.0, 24.0, 23.0, 40.0, false),
  ('dog', 'shih-tzu', 'Shih Tzu', 'شيه تزو', 'S', 4.00, 7.20, 40.0, 30.0, 28.0, 50.0, false),
  ('dog', 'chihuahua', 'Chihuahua', 'تشيواوا', 'XS', 1.50, 3.00, 29.0, 22.0, 21.0, 36.0, false),
  ('dog', 'yorkshire-terrier', 'Yorkshire Terrier', 'يوركشاير تيرير', 'XS', 1.80, 3.20, 31.0, 23.0, 22.0, 38.0, false),
  ('dog', 'maltese', 'Maltese', 'مالتيز', 'S', 2.50, 4.00, 34.0, 26.0, 24.0, 43.0, false),
  ('dog', 'toy-poodle', 'Poodle (Toy / Mini)', 'بودل (توي / ميني)', 'S', 3.00, 7.50, 39.0, 31.0, 27.0, 50.0, false),
  ('dog', 'pug', 'Pug', 'باغ', 'M', 6.00, 9.00, 47.0, 32.0, 35.0, 52.0, false),
  ('dog', 'cavalier-king-charles', 'Cavalier King Charles Spaniel', 'كافاليير كينغ تشارلز', 'M', 5.50, 8.50, 44.0, 34.0, 31.0, 54.0, false),
  ('dog', 'bichon-frise', 'Bichon Frise', 'بيشون فريزي', 'S', 4.50, 7.00, 41.0, 31.0, 28.0, 50.0, false),
  ('dog', 'dachshund', 'Dachshund (Mini)', 'داشهند (ميني)', 'S', 4.00, 5.50, 38.0, 34.0, 26.0, 52.0, false),
  ('dog', 'corgi', 'Pembroke Welsh Corgi', 'كورجي', 'L', 10.00, 14.00, 54.0, 42.0, 37.0, 68.0, false),
  ('dog', 'beagle', 'Beagle', 'بيغل', 'L', 9.00, 13.50, 53.0, 40.0, 36.0, 65.0, false),
  ('dog', 'cocker-spaniel', 'Cocker Spaniel', 'كوكر سبانيل', 'L', 11.00, 15.00, 56.0, 43.0, 37.0, 70.0, false),
  ('dog', 'golden-retriever', 'Golden Retriever', 'غولدن ريتريفر', 'XL', 25.00, 34.00, 76.0, 60.0, 48.0, 95.0, false),
  ('dog', 'labrador-retriever', 'Labrador Retriever', 'لابرادور ريتريفر', 'XL', 25.00, 36.00, 78.0, 60.0, 50.0, 95.0, false),
  ('dog', 'german-shepherd', 'German Shepherd', 'جيرمن شيبرد', 'XL', 28.00, 40.00, 80.0, 64.0, 52.0, 100.0, false),
  ('dog', 'siberian-husky', 'Siberian Husky', 'هاسكي سيبيري', 'XL', 18.00, 27.00, 69.0, 55.0, 45.0, 88.0, false),
  ('cat', 'persian', 'Persian', 'شيرازي (فارسي)', 'M', 3.20, 5.50, 38.0, 30.0, 25.0, 48.0, false),
  ('cat', 'british-shorthair', 'British Shorthair', 'بريتيش شورت هير', 'M', 3.80, 6.50, 41.0, 32.0, 27.0, 52.0, false),
  ('cat', 'scottish-fold', 'Scottish Fold', 'سكوتش فولد', 'M', 3.00, 5.50, 38.0, 30.0, 25.0, 48.0, false),
  ('cat', 'siamese', 'Siamese', 'سيامي', 'S', 2.80, 4.80, 34.0, 29.0, 23.0, 46.0, false),
  ('cat', 'ragdoll', 'Ragdoll', 'راغدول', 'L', 4.50, 8.50, 44.0, 36.0, 29.0, 58.0, false),
  ('cat', 'maine-coon', 'Maine Coon', 'ماين كون', 'XL', 5.50, 10.00, 48.0, 40.0, 32.0, 65.0, false),
  ('cat', 'domestic-shorthair', 'Domestic Shorthair / Arabian Mau', 'قط منزلي قصير الشعر / ماو عربي', 'M', 3.20, 5.50, 37.0, 30.0, 24.0, 49.0, false)
ON CONFLICT (slug) DO UPDATE SET
  species = EXCLUDED.species,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  size_class = EXCLUDED.size_class,
  weight_kg_min = EXCLUDED.weight_kg_min,
  weight_kg_max = EXCLUDED.weight_kg_max,
  chest_cm_typical = EXCLUDED.chest_cm_typical,
  back_cm_typical = EXCLUDED.back_cm_typical,
  neck_cm_typical = EXCLUDED.neck_cm_typical,
  length_cm_typical = EXCLUDED.length_cm_typical;

-- ============================================================================
-- 5. reward_points_ledger, my_reward_balance View, Earn Trigger & redeem_points
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reward_points_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  points int NOT NULL,
  kind text NOT NULL CHECK (kind IN ('earn', 'redeem', 'adjust', 'expire')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reward_points_user ON public.reward_points_ledger (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_points_earn_order
  ON public.reward_points_ledger (order_id)
  WHERE kind = 'earn';

ALTER TABLE public.reward_points_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner reads own reward points" ON public.reward_points_ledger;
CREATE POLICY "Owner reads own reward points"
  ON public.reward_points_ledger
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admin manages reward points" ON public.reward_points_ledger;
CREATE POLICY "Admin manages reward points"
  ON public.reward_points_ledger
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE VIEW public.my_reward_balance
WITH (security_invoker = true) AS
SELECT
  user_id,
  COALESCE(SUM(points), 0)::int AS balance_points
FROM public.reward_points_ledger
WHERE user_id = auth.uid()
GROUP BY user_id;

GRANT SELECT ON public.my_reward_balance TO authenticated;

CREATE OR REPLACE FUNCTION public.redeem_points(p_points int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_settings jsonb;
  v_enabled boolean := false;
  v_rate numeric(10,3) := 1.000;
  v_balance int := 0;
  v_credit_kwd numeric(10,3) := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT value INTO v_settings FROM public.store_settings WHERE key = 'rewards';
  v_enabled := COALESCE((v_settings ->> 'enabled')::boolean, false);
  v_rate := GREATEST(0, COALESCE((v_settings ->> 'kwd_per_100_points')::numeric, 1.000));

  IF NOT v_enabled THEN
    RAISE EXCEPTION 'Rewards program is not currently enabled' USING ERRCODE = '22023';
  END IF;

  IF p_points IS NULL OR p_points < 100 THEN
    RAISE EXCEPTION 'Minimum redemption is 100 points' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(points), 0)::int INTO v_balance
  FROM public.reward_points_ledger
  WHERE user_id = v_uid;

  IF v_balance < p_points THEN
    RAISE EXCEPTION 'Insufficient reward points balance' USING ERRCODE = 'P0001';
  END IF;

  v_credit_kwd := round(((p_points::numeric / 100.0) * v_rate)::numeric, 3);
  IF v_credit_kwd <= 0 THEN
    RAISE EXCEPTION 'Redemption credit must be positive' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.reward_points_ledger (user_id, points, kind, note)
  VALUES (v_uid, -p_points, 'redeem', format('Converted %s points to %s KWD credit', p_points, v_credit_kwd));

  INSERT INTO public.store_credit_ledger (user_id, amount_kwd, reason, reference_id)
  VALUES (v_uid, v_credit_kwd, 'reward_points_redemption', NULL);

  RETURN jsonb_build_object(
    'redeemed_points', p_points,
    'credit_added_kwd', v_credit_kwd,
    'remaining_points', v_balance - p_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_points(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_points(int) TO authenticated;

-- ============================================================================
-- 6. subscriptions Table + Owner RPCs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  source_order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  interval_weeks int NOT NULL CHECK (interval_weeks IN (2, 4, 6)),
  next_run_on date NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON public.subscriptions (user_id, created_at DESC);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner reads own subscriptions" ON public.subscriptions;
CREATE POLICY "Owner reads own subscriptions"
  ON public.subscriptions
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admin manages subscriptions" ON public.subscriptions;
CREATE POLICY "Admin manages subscriptions"
  ON public.subscriptions
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.pause_subscription(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.subscriptions
  SET status = 'paused'
  WHERE id = p_id AND user_id = v_uid AND status <> 'cancelled';

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.resume_subscription(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.subscriptions
  SET status = 'active'
  WHERE id = p_id AND user_id = v_uid AND status = 'paused';

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.skip_next_delivery(p_id uuid)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_next date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE id = p_id AND user_id = v_uid AND status <> 'cancelled';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription not found' USING ERRCODE = 'P0002';
  END IF;

  v_next := COALESCE(v_sub.next_run_on, (now() AT TIME ZONE 'Asia/Kuwait')::date + (v_sub.interval_weeks * 7)) + (v_sub.interval_weeks * 7);

  UPDATE public.subscriptions
  SET next_run_on = v_next
  WHERE id = p_id;

  RETURN v_next;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_subscription(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.subscriptions
  SET status = 'cancelled'
  WHERE id = p_id AND user_id = v_uid;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.pause_subscription(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resume_subscription(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.skip_next_delivery(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_subscription(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pause_subscription(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resume_subscription(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.skip_next_delivery(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_subscription(uuid) TO authenticated;

-- ============================================================================
-- 7. orders columns & Delivered Trigger (Rewards Earn + Subscription Schedule)
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reward_points_earned int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS express_requested boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.handle_order_delivered_v2()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'delivered' AND (OLD.status IS DISTINCT FROM 'delivered') THEN
    IF NEW.user_id IS NOT NULL AND COALESCE(NEW.reward_points_earned, 0) > 0 THEN
      INSERT INTO public.reward_points_ledger (user_id, order_id, points, kind, note)
      VALUES (NEW.user_id, NEW.id, NEW.reward_points_earned, 'earn', 'Earned from order ' || NEW.order_number)
      ON CONFLICT (order_id) WHERE kind = 'earn' DO NOTHING;
    END IF;

    UPDATE public.subscriptions
    SET next_run_on = (now() AT TIME ZONE 'Asia/Kuwait')::date + (interval_weeks * 7)
    WHERE source_order_id = NEW.id
      AND next_run_on IS NULL
      AND status <> 'cancelled';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_delivered_v2 ON public.orders;
CREATE TRIGGER trg_order_delivered_v2
  AFTER UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_order_delivered_v2();

-- ============================================================================
-- 8. Extend create_order (preserves 0010 + 0011 rules completely)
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
  v_eff_base numeric(10,3);
  v_eff_sale numeric(10,3);
  v_unit_price numeric(10,3);
  v_purchase_type text;
  v_interval_weeks int;
  v_sub_discount_pct numeric(4,1);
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
  v_sub_items jsonb := '[]'::jsonb;
  v_sub_interval int := NULL;
  v_has_subscription boolean := false;
  v_uid uuid := auth.uid();
  v_order_id uuid;
  v_order_number text;
  v_public_token text := encode(gen_random_bytes(24), 'hex');
  v_delivery_type text := COALESCE(NULLIF(trim(payload ->> 'delivery_type'), ''), 'standard');
  v_express_requested boolean := COALESCE((payload ->> 'express_requested')::boolean, v_delivery_type = 'express');
  v_express_fallback_reason text := NULL;
  v_payment_method text := COALESCE(NULLIF(trim(payload ->> 'payment_method'), ''), 'cod');
  v_initial_status text;
  v_expires_at timestamptz := NULL;
  v_coupon_code text := NULLIF(upper(trim(COALESCE(payload ->> 'coupon_code', ''))), '');
  v_coupon_res jsonb;
  v_coupon_stackable boolean := false;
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

  -- Settings from store_settings
  v_del_settings jsonb;
  v_exp_settings jsonb;
  v_rew_settings jsonb;
  v_sub_settings jsonb;
  v_std_fee numeric(10,3) := 1.500;
  v_free_thresh numeric(10,3) := 15.000;
  v_exp_enabled boolean := false;
  v_exp_fee numeric(10,3) := 2.000;
  v_exp_cutoff text := '17:00';
  v_exp_hours text := '09:00-21:00';
  v_exp_start_time time;
  v_exp_end_time time;
  v_exp_cutoff_time time;
  v_kw_now time := (now() AT TIME ZONE 'Asia/Kuwait')::time;
  v_all_express_eligible boolean := true;
  v_area_slugs jsonb := '[]'::jsonb;
  v_rew_enabled boolean := false;
  v_points_per_kwd numeric := 1;
  v_reward_points_earned int := 0;
  v_line_points int := 0;
  v_sub_enabled boolean := false;
  v_sub_default_pct numeric(4,1) := 10;
  v_sub_intervals jsonb := '[2,4,6]'::jsonb;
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

  -- Load store_settings safely
  SELECT value INTO v_del_settings FROM public.store_settings WHERE key = 'delivery';
  SELECT value INTO v_exp_settings FROM public.store_settings WHERE key = 'express';
  SELECT value INTO v_rew_settings FROM public.store_settings WHERE key = 'rewards';
  SELECT value INTO v_sub_settings FROM public.store_settings WHERE key = 'subscription';

  v_std_fee := GREATEST(0, COALESCE((v_del_settings ->> 'standard_fee_kwd')::numeric, 1.500));
  v_free_thresh := GREATEST(0, COALESCE((v_del_settings ->> 'free_threshold_kwd')::numeric, 15.000));

  v_exp_enabled := COALESCE((v_exp_settings ->> 'enabled')::boolean, false);
  v_exp_fee := GREATEST(0, COALESCE((v_exp_settings ->> 'fee_kwd')::numeric, 2.000));
  v_exp_cutoff := COALESCE(NULLIF(v_exp_settings ->> 'cutoff_time', ''), '17:00');
  v_exp_hours := COALESCE(NULLIF(v_exp_settings ->> 'service_hours', ''), '09:00-21:00');
  v_area_slugs := COALESCE(v_exp_settings -> 'area_slugs', '[]'::jsonb);

  v_rew_enabled := COALESCE((v_rew_settings ->> 'enabled')::boolean, false);
  v_points_per_kwd := GREATEST(0, COALESCE((v_rew_settings ->> 'points_per_kwd')::numeric, 1));

  v_sub_enabled := COALESCE((v_sub_settings ->> 'enabled')::boolean, false);
  v_sub_default_pct := GREATEST(0, LEAST(30, COALESCE((v_sub_settings ->> 'default_discount_percent')::numeric, 10)));
  v_sub_intervals := COALESCE(v_sub_settings -> 'intervals', '[2,4,6]'::jsonb);

  -- Lazy release: reclaim expired awaiting_payment holds before locking variants & verifying stock
  PERFORM public.release_expired_holds();

  IF v_payment_method IN ('knet', 'apple_pay', 'card') THEN
    v_initial_status := 'awaiting_payment';
    v_expires_at := now() + interval '15 minutes';
  ELSE
    v_initial_status := 'pending';
    v_expires_at := NULL;
  END IF;

  -- 1. Lock variants, verify active/stock, compute variant & subscription pricing + reward points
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

    IF NOT COALESCE(v_product.express_eligible, false) THEN
      v_all_express_eligible := false;
    END IF;

    -- Variant-level price fallback to product price
    v_eff_base := COALESCE(v_variant.price_kwd, v_product.price_kwd);
    v_eff_sale := COALESCE(
      v_variant.sale_price_kwd,
      CASE WHEN v_variant.price_kwd IS NULL THEN v_product.sale_price_kwd ELSE NULL END
    );
    IF v_eff_sale IS NOT NULL AND v_eff_sale < v_eff_base THEN
      v_unit_price := v_eff_sale;
    ELSE
      v_unit_price := v_eff_base;
    END IF;

    v_purchase_type := COALESCE(NULLIF(trim(v_item ->> 'purchase_type'), ''), 'one_time');
    v_interval_weeks := NULLIF(v_item ->> 'interval_weeks', '')::int;

    IF v_purchase_type = 'subscription' THEN
      IF NOT COALESCE(v_product.is_subscribable, false)
         OR NOT v_sub_enabled
         OR v_uid IS NULL
         OR v_interval_weeks IS NULL
         OR NOT (v_sub_intervals ? (v_interval_weeks::text)) THEN
        v_purchase_type := 'one_time';
        v_interval_weeks := NULL;
      ELSE
        v_sub_discount_pct := COALESCE(v_product.subscription_discount_percent, v_sub_default_pct);
        IF v_sub_discount_pct > 0 THEN
          v_unit_price := round((v_unit_price * (1.0 - (v_sub_discount_pct / 100.0)))::numeric, 3);
        END IF;
        v_has_subscription := true;
        v_sub_interval := COALESCE(v_sub_interval, v_interval_weeks);
      END IF;
    END IF;

    v_line_total := round((v_unit_price * v_qty)::numeric, 3);
    v_subtotal := v_subtotal + v_line_total;

    IF v_rew_enabled AND v_uid IS NOT NULL THEN
      v_line_points := COALESCE(v_product.reward_points, floor(v_unit_price * v_points_per_kwd)::int) * v_qty;
      v_reward_points_earned := v_reward_points_earned + GREATEST(0, v_line_points);
    END IF;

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
      'dimension_label', v_variant.dimension_label,
      'color_name', v_variant.color_name,
      'unit_price_kwd', v_unit_price,
      'quantity', v_qty,
      'purchase_type', v_purchase_type,
      'interval_weeks', v_interval_weeks,
      'line_total_kwd', v_line_total,
      'image_url', COALESCE(v_main_img, '')
    );

    IF v_purchase_type = 'subscription' THEN
      v_sub_items := v_sub_items || jsonb_build_object(
        'product_id', v_product.id,
        'variant_id', v_variant.id,
        'slug', v_product.slug,
        'name_en', v_product.name_en,
        'name_ar', v_product.name_ar,
        'size', v_variant.size,
        'color_name', v_variant.color_name,
        'quantity', v_qty,
        'interval_weeks', v_interval_weeks,
        'unit_price_kwd', v_unit_price
      );
    END IF;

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

  -- 3. Validate & apply coupon (prevent stacking with subscription lines unless stackable)
  IF v_coupon_code IS NOT NULL THEN
    SELECT COALESCE(stackable, false) INTO v_coupon_stackable
    FROM public.coupons
    WHERE upper(code) = v_coupon_code
    LIMIT 1;

    IF v_has_subscription AND NOT COALESCE(v_coupon_stackable, false) THEN
      RAISE EXCEPTION 'Coupon cannot stack with subscription items' USING ERRCODE = '22023';
    END IF;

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

  -- 4. Delivery & Express validation from store_settings
  IF v_delivery_type = 'express' OR v_express_requested THEN
    v_exp_start_time := COALESCE(split_part(v_exp_hours, '-', 1)::time, '09:00'::time);
    v_exp_end_time := COALESCE(split_part(v_exp_hours, '-', 2)::time, '21:00'::time);
    v_exp_cutoff_time := v_exp_cutoff::time;

    IF NOT v_exp_enabled THEN
      v_express_fallback_reason := 'express_disabled';
    ELSIF NOT v_all_express_eligible THEN
      v_express_fallback_reason := 'cart_contains_ineligible_items';
    ELSIF jsonb_array_length(v_area_slugs) > 0 AND NOT (v_area_slugs ? lower(v_area)) THEN
      v_express_fallback_reason := 'area_outside_express_zone';
    ELSIF v_kw_now < v_exp_start_time OR v_kw_now > v_exp_end_time OR v_kw_now >= v_exp_cutoff_time THEN
      v_express_fallback_reason := 'outside_express_hours';
    END IF;

    IF v_express_fallback_reason IS NOT NULL THEN
      v_delivery_type := 'standard';
      v_express_requested := false;
    ELSE
      v_delivery_type := 'express';
      v_express_requested := true;
    END IF;
  END IF;

  IF v_delivery_type = 'express' THEN
    v_delivery_fee := v_exp_fee;
  ELSIF v_net_merch >= v_free_thresh THEN
    v_delivery_fee := 0.000;
  ELSE
    v_delivery_fee := v_std_fee;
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
    express_requested,
    reward_points_earned,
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
    v_express_requested,
    v_reward_points_earned,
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

  IF v_has_subscription AND v_uid IS NOT NULL AND jsonb_array_length(v_sub_items) > 0 THEN
    INSERT INTO public.subscriptions (
      user_id,
      source_order_id,
      items,
      interval_weeks,
      next_run_on,
      status,
      address
    )
    VALUES (
      v_uid,
      v_order_id,
      v_sub_items,
      COALESCE(v_sub_interval, 4),
      NULL,
      'active',
      jsonb_build_object(
        'governorate', v_governorate,
        'area', v_area,
        'block', v_block,
        'street', v_street,
        'house_building', v_house
      )
    );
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
    'delivery_type', v_delivery_type,
    'express_requested', v_express_requested,
    'express_fallback_reason', v_express_fallback_reason,
    'reward_points_earned', v_reward_points_earned,
    'credit_used_kwd', v_credit_used,
    'total_kwd', v_total,
    'payment_method', v_payment_method,
    'payment_status', 'pending',
    'status', v_initial_status
  );
END;
$$;

-- Grants matching 0006 baseline (RLS enforces strict access)
GRANT SELECT ON TABLE public.store_settings, public.breeds TO anon, authenticated;
GRANT SELECT ON TABLE public.reward_points_ledger, public.subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.store_settings, public.breeds, public.reward_points_ledger, public.subscriptions TO authenticated;
