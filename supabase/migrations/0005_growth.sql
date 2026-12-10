-- Pawvia Phase 4B Accounts, Reviews, Referrals & Care Corner (Idempotent)
-- Paste into Supabase SQL Editor after 0001-0004.

-- ============================================================================
-- 1. Storage Policy for Pet Profile Photos (product-images/pets/{uid}/...)
-- ============================================================================

DROP POLICY IF EXISTS "pawvia_pets_user_insert" ON storage.objects;
CREATE POLICY "pawvia_pets_user_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = 'pets'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'avif')
  );

DROP POLICY IF EXISTS "pawvia_pets_user_delete" ON storage.objects;
CREATE POLICY "pawvia_pets_user_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = 'pets'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

-- ============================================================================
-- 2. Verified-Purchase Review Submission RPC (rate-limited, server-verified)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.submit_review(payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_product_id uuid := (payload ->> 'product_id')::uuid;
  v_rating int := (payload ->> 'rating')::int;
  v_title text := trim(COALESCE(payload ->> 'title', ''));
  v_body text := trim(COALESCE(payload ->> 'body', ''));
  v_author text := trim(COALESCE(payload ->> 'author_name', ''));
  v_pet_name text := NULLIF(trim(COALESCE(payload ->> 'pet_name', '')), '');
  v_photos text[] := COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(payload -> 'pet_photo_urls', '[]'::jsonb))),
    ARRAY[]::text[]
  );
  v_recent_count int := 0;
  v_existing_for_product int := 0;
  v_verified boolean := false;
  v_review_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a review' USING ERRCODE = '42501';
  END IF;

  IF v_rating < 1 OR v_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5' USING ERRCODE = '22023';
  END IF;

  IF v_title = '' OR v_body = '' OR v_author = '' THEN
    RAISE EXCEPTION 'Author, title, and review body are required' USING ERRCODE = '22023';
  END IF;

  IF array_length(v_photos, 1) > 3 THEN
    RAISE EXCEPTION 'Maximum 3 pet photos allowed per review' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: max 1 review per product per user, and max 5 reviews per hour
  SELECT COUNT(*)::int INTO v_existing_for_product
  FROM public.reviews
  WHERE user_id = v_uid AND product_id = v_product_id;

  IF v_existing_for_product > 0 THEN
    RAISE EXCEPTION 'You have already reviewed this product' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::int INTO v_recent_count
  FROM public.reviews
  WHERE user_id = v_uid AND created_at >= now() - interval '1 hour';

  IF v_recent_count >= 5 THEN
    RAISE EXCEPTION 'Rate limit exceeded; please try again later' USING ERRCODE = '22023';
  END IF;

  -- Compute Verified Purchase strictly server-side from non-cancelled buyer orders
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.user_id = v_uid
      AND o.status <> 'cancelled'
      AND o.items @> jsonb_build_array(jsonb_build_object('product_id', v_product_id::text))
  ) INTO v_verified;

  INSERT INTO public.reviews (
    product_id,
    user_id,
    author_name,
    rating,
    title,
    body,
    pet_name,
    pet_photo_urls,
    is_verified_purchase,
    status
  )
  VALUES (
    v_product_id,
    v_uid,
    v_author,
    v_rating,
    v_title,
    v_body,
    v_pet_name,
    v_photos,
    v_verified,
    'pending'
  )
  RETURNING id INTO v_review_id;

  RETURN jsonb_build_object(
    'id', v_review_id,
    'is_verified_purchase', v_verified,
    'status', 'pending'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_review(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_review(jsonb) TO authenticated;

-- ============================================================================
-- 3. Referrals Table, RLS, RPCs & Delivered-Order Credit Trigger
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code text NOT NULL,
  status text NOT NULL DEFAULT 'code_owner' CHECK (status IN ('code_owner', 'pending', 'rewarded')),
  reward_kwd numeric(10,3) NOT NULL DEFAULT 1.000,
  created_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_owner_row
  ON public.referrals (referrer_user_id)
  WHERE referred_user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_code_owner_unique
  ON public.referrals (upper(referral_code))
  WHERE referred_user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_referrals_referred_unique
  ON public.referrals (referred_user_id)
  WHERE referred_user_id IS NOT NULL;

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referrals_owner_read" ON public.referrals;
CREATE POLICY "referrals_owner_read"
  ON public.referrals FOR SELECT
  TO authenticated
  USING (auth.uid() = referrer_user_id OR auth.uid() = referred_user_id);

DROP POLICY IF EXISTS "referrals_admin_read" ON public.referrals;
CREATE POLICY "referrals_admin_read"
  ON public.referrals FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.get_or_create_referral_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT referral_code INTO v_code
  FROM public.referrals
  WHERE referrer_user_id = v_uid AND referred_user_id IS NULL
  LIMIT 1;

  IF FOUND THEN
    RETURN v_code;
  END IF;

  v_code := 'PAW-' || upper(substr(replace(v_uid::text, '-', ''), 1, 6));

  INSERT INTO public.referrals (referrer_user_id, referred_user_id, referral_code, status)
  VALUES (v_uid, NULL, v_code, 'code_owner')
  ON CONFLICT DO NOTHING;

  SELECT referral_code INTO v_code
  FROM public.referrals
  WHERE referrer_user_id = v_uid AND referred_user_id IS NULL
  LIMIT 1;

  RETURN v_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_referral_code(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(COALESCE(p_code, '')));
  v_referrer uuid;
BEGIN
  IF v_uid IS NULL OR v_clean = '' THEN
    RETURN false;
  END IF;

  SELECT referrer_user_id INTO v_referrer
  FROM public.referrals
  WHERE upper(referral_code) = v_clean AND referred_user_id IS NULL
  LIMIT 1;

  -- Fraud checks: valid referrer, no self-referral, only one referral claim per user
  IF NOT FOUND OR v_referrer = v_uid THEN
    RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM public.referrals WHERE referred_user_id = v_uid) THEN
    RETURN false;
  END IF;

  INSERT INTO public.referrals (referrer_user_id, referred_user_id, referral_code, status, reward_kwd)
  VALUES (v_referrer, v_uid, v_clean, 'pending', 1.000)
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.reward_referral_on_delivered()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref public.referrals%ROWTYPE;
  v_prior_delivered int := 0;
BEGIN
  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND NEW.user_id IS NOT NULL THEN
    SELECT * INTO v_ref
    FROM public.referrals
    WHERE referred_user_id = NEW.user_id
      AND status = 'pending'
    FOR UPDATE;

    IF FOUND AND v_ref.referrer_user_id <> NEW.user_id THEN
      SELECT COUNT(*)::int INTO v_prior_delivered
      FROM public.orders
      WHERE user_id = NEW.user_id AND status = 'delivered' AND id <> NEW.id;

      IF v_prior_delivered = 0 THEN
        UPDATE public.referrals
        SET status = 'rewarded', rewarded_at = now()
        WHERE id = v_ref.id;

        INSERT INTO public.store_credit_ledger (user_id, amount_kwd, reason, reference_id)
        VALUES
          (v_ref.referrer_user_id, v_ref.reward_kwd, 'referral_reward_referrer', NEW.order_number),
          (NEW.user_id, v_ref.reward_kwd, 'referral_reward_referred', NEW.order_number);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_referral_reward ON public.orders;
CREATE TRIGGER trg_orders_referral_reward
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.reward_referral_on_delivered();

REVOKE ALL ON FUNCTION public.get_or_create_referral_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_referral_code() TO authenticated;

REVOKE ALL ON FUNCTION public.claim_referral_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_referral_code(text) TO authenticated;

-- ============================================================================
-- 4. Birthday Coupons Generator RPC (Admin-only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_generate_birthday_coupons()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pet record;
  v_month int := EXTRACT(MONTH FROM now() AT TIME ZONE 'Asia/Kuwait')::int;
  v_yymm text := to_char(now() AT TIME ZONE 'Asia/Kuwait', 'YYMM');
  v_end_month timestamptz := (date_trunc('month', now() AT TIME ZONE 'Asia/Kuwait') + interval '1 month' - interval '1 second');
  v_code text;
  v_created text[] := ARRAY[]::text[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  FOR v_pet IN
    SELECT id, name
    FROM public.pet_profiles
    WHERE birthday IS NOT NULL AND EXTRACT(MONTH FROM birthday)::int = v_month
  LOOP
    v_code := 'BDAY-' || upper(regexp_replace(v_pet.name, '[^A-Za-z0-9]', '', 'g'));
    IF length(v_code) < 6 THEN
      v_code := 'BDAYPET';
    END IF;
    v_code := left(v_code, 10) || '-' || v_yymm || '-' || upper(left(replace(v_pet.id::text, '-', ''), 3));

    INSERT INTO public.coupons (code, type, value, min_order_kwd, max_uses, per_customer_limit, expires_at, is_active)
    VALUES (v_code, 'percent', 15.000, 5.000, 1, 1, v_end_month, true)
    ON CONFLICT (code) DO NOTHING;

    IF FOUND THEN
      v_created := array_append(v_created, v_code);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'count', COALESCE(array_length(v_created, 1), 0),
    'codes', to_jsonb(v_created)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_generate_birthday_coupons() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_generate_birthday_coupons() TO authenticated;

-- ============================================================================
-- 5. Care Corner Articles Table, RLS & Seeded Bilingual Articles
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.care_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title_en text NOT NULL,
  title_ar text NOT NULL,
  excerpt_en text NOT NULL DEFAULT '',
  excerpt_ar text NOT NULL DEFAULT '',
  body_en text NOT NULL DEFAULT '',
  body_ar text NOT NULL DEFAULT '',
  cover_url text NULL,
  tags text[] NOT NULL DEFAULT '{}',
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_care_articles_updated_at ON public.care_articles;
CREATE TRIGGER trg_care_articles_updated_at
  BEFORE UPDATE ON public.care_articles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_care_articles_published
  ON public.care_articles (published, published_at DESC);

ALTER TABLE public.care_articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "care_articles_public_read_published" ON public.care_articles;
CREATE POLICY "care_articles_public_read_published"
  ON public.care_articles FOR SELECT
  TO anon, authenticated
  USING (published = true);

DROP POLICY IF EXISTS "care_articles_admin_all" ON public.care_articles;
CREATE POLICY "care_articles_admin_all"
  ON public.care_articles FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.care_articles (
  slug,
  title_en,
  title_ar,
  excerpt_en,
  excerpt_ar,
  body_en,
  body_ar,
  cover_url,
  tags,
  published,
  published_at
)
VALUES
  (
    'kuwait-winter-knitwear-guide',
    'Kuwait Winter Knitwear Guide',
    'دليل الملابس الشتوية المحبوكة في الكويت',
    'Keep dogs and cats comfortable through crisp Kuwait desert evenings and indoor air conditioning with breathable knit layers.',
    'حافظ على راحة الكلاب والقطط خلال ليالي الشتاء الباردة وأجواء التكييف المنزلي بطبقات محبوكة تسمح بالتهوية.',
    E'## Why Pets Need Light Layers in Kuwait\n\nEven though Kuwait winters are mild by day, evening desert breezes and chilled indoor AC can leave short-haired dogs and indoor cats shivering.\n\n- **Choose breathable yarns:** Soft acrylic-cotton knits keep warmth in without trapping excess moisture.\n- **Check underarm mobility:** Look for ribbed cuffs that stretch gently around the chest and shoulders.\n- **Plush coats for late walks:** Switch to a fleece-lined harness coat for breezy Corniche strolls.\n\n[Browse Winter Clothing](/en/shop/clothing)',
    E'## لماذا تحتاج الحيوانات الأليفة لطبقات دافئة في شتاء الكويت\n\nرغم اعتدال نهار الشتاء في الكويت، إلا أن نسيم المساء البارد وهواء المكيفات قد يسبب البرودة للكلاب قصيرة الشعر والقطط المنزلية.\n\n- **اختر خيوطاً تسمح بالتهوية:** الكنزات المحبوكة الناعمة تحفظ الدفء دون حبس الرطوبة.\n- **تأكد من حرية الحركة:** الأساور المضلعة تمنح راحة مثالية حول الصدر والأكتاف.\n- **معاطف القطيفة للمشي المسائي:** مثالية للنزهات المسائية على الواجهة البحرية.\n\n[تصفح الملابس الشتوية](/ar/shop/clothing)',
    '/demo/nordic-black-cat.jpg',
    ARRAY['winter', 'knitwear', 'kuwait']::text[],
    true,
    now()
  ),
  (
    'protecting-paws-kuwait-summer',
    'Protecting Paws in the Kuwait Summer',
    'حماية كفوف أليفك في صيف الكويت',
    'Practical daily tips for timing walks, checking pavement heat, and keeping paws moisturized during hot months.',
    'نصائح يومية عملية لاختيار أوقات المشي وفحص حرارة الأرصفة وترطيب الكفوف خلال أشهر الصيف الحارة.',
    E'## The 5-Second Pavement Test\n\nBefore stepping out in Kuwait summer heat, place the back of your hand on the asphalt for five seconds. If it feels too hot for your hand, it is too hot for paws.\n\n- **Walk at dawn or after sunset:** Early morning and late evening walks keep your pet safe and cool.\n- **Hydration & quick rinses:** Keep fresh water handy and wipe paws after sandy walks.\n- **Indoor enrichment:** Rotate squeaky toys and rope chews indoors when midday heat peaks.\n\n[Explore Toys & Walk Gear](/en/shop/toys)',
    E'## اختبار الخمس ثوانٍ للأرصفة\n\nقبل الخروج في حرارة صيف الكويت، ضع ظهر يدك على الرصيف لمدة خمس ثوانٍ؛ إذا كان ساخناً على يدك فهو مؤذٍ لكفوف أليفك.\n\n- **المشي فجراً أو بعد الغروب:** الأوقات الباردة تحمي أليفك من الإجهاد الحراري.\n- **الترطيب المستمر:** احمل معك ماءً عذباً وامسح الكفوف بعد المشي على الرمل.\n- **ألعاب منزلية ممتعة:** استبدل جولات الظهيرة بألعاب المضغ والتسلية داخل المنزل.\n\n[اكتشف الألعاب ومستلزمات المشي](/ar/shop/toys)',
    '/demo/pink-bow-main.jpg',
    ARRAY['summer', 'paw-care', 'kuwait']::text[],
    true,
    now()
  ),
  (
    'how-to-measure-your-pet',
    'How to Measure Your Pet for the Perfect Fit',
    'كيف تقيس حيوانك الأليف لاختيار المقاس المثالي',
    'Measure neck girth, chest circumference, and back length in 60 seconds, then calculate your exact Pawvia size.',
    'قِس محيط الرقبة ومحيط الصدر وطول الظهر في 60 ثانية واحسب مقاس بافيا المناسب فوراً.',
    E'## Three Quick Measurements\n\nGrab a soft fabric tape measure while your dog or cat is standing calmly:\n\n1. **Neck Girth:** Measure loosely around the collar line.\n2. **Chest Girth:** Measure the widest part of the ribcage behind the front legs.\n3. **Back Length:** Measure from the base of the neck to the base of the tail.\n\nReady to find your match? [Open the Smart Size Calculator](/en/size-guide)',
    E'## ثلاثة قياسات سريعة\n\nاستخدم شريط قياس قماشي مرن أثناء وقوف أليفك بهدوء:\n\n1. **محيط الرقبة:** قِس برفق حول موضع الطوق.\n2. **محيط الصدر:** قِس أوسع جزء من القفص الصدري خلف الأرجل الأمامية.\n3. **طول الظهر:** قِس من قاعدة الرقبة حتى بداية الذيل.\n\nجاهز لمعرفة المقاس؟ [افتح حاسبة المقاسات الذكية](/ar/size-guide)',
    '/demo/plush-hood-collage.jpg',
    ARRAY['sizing', 'fit-guide', 'clothing']::text[],
    true,
    now()
  )
ON CONFLICT (slug) DO UPDATE SET
  title_en = EXCLUDED.title_en,
  title_ar = EXCLUDED.title_ar,
  excerpt_en = EXCLUDED.excerpt_en,
  excerpt_ar = EXCLUDED.excerpt_ar,
  body_en = EXCLUDED.body_en,
  body_ar = EXCLUDED.body_ar,
  cover_url = EXCLUDED.cover_url,
  tags = EXCLUDED.tags,
  published = EXCLUDED.published;
