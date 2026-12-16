-- Pawvia V2 Home & Merchandising Schema (Idempotent)
-- Migration 0012: collections, collection_counts() RPC, pet_tips, product_media,
-- and products.key_spec_en/ar + bundle_spotlight.
-- Safe to run repeatedly in the Supabase SQL Editor after 0001-0011.

-- ============================================================================
-- 1. collections Table + Seed
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title_en text NOT NULL,
  title_ar text NOT NULL,
  hook_en text NOT NULL DEFAULT '',
  hook_ar text NOT NULL DEFAULT '',
  image_url text NULL,
  filter jsonb NOT NULL DEFAULT '{}'::jsonb,
  href text NULL,
  bento_size text NOT NULL DEFAULT 'small'
    CHECK (bento_size IN ('hero', 'wide', 'tall', 'small')),
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collections_active_sort
  ON public.collections (is_active, sort_order);

DROP TRIGGER IF EXISTS trg_collections_updated_at ON public.collections;
CREATE TRIGGER trg_collections_updated_at
  BEFORE UPDATE ON public.collections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active collections" ON public.collections;
CREATE POLICY "Public can view active collections"
  ON public.collections
  FOR SELECT
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin can manage collections" ON public.collections;
CREATE POLICY "Admin can manage collections"
  ON public.collections
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.collections (
  id,
  slug,
  title_en,
  title_ar,
  hook_en,
  hook_ar,
  image_url,
  filter,
  href,
  bento_size,
  sort_order,
  is_active
)
VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    'dogs',
    'Dogs',
    'الكلاب',
    'Warm knits & outdoor walk essentials',
    'كنزات دافئة ومستلزمات تمشية أنيقة',
    '/demo/crops/plush-hood-main.webp',
    '{"pet_type": "dog"}'::jsonb,
    '/pets/dogs',
    'hero',
    10,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    'cats',
    'Cats',
    'القطط',
    'Soft layers & cozy indoor favorites',
    'طبقات ناعمة ومختارات منزلية مريحة',
    '/demo/crops/hero-cat.webp',
    '{"pet_type": "cat"}'::jsonb,
    '/pets/cats',
    'tall',
    20,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333303',
    'winter-knitwear',
    'Winter Knitwear',
    'ملابس الشتاء المحبوكة',
    'Warm knits for chilly Kuwait nights',
    'كنزات دافئة لأمسيات الكويت الباردة',
    '/demo/crops/pink-bow-lifestyle.webp',
    '{"tag": "winter"}'::jsonb,
    NULL,
    'wide',
    30,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333304',
    'orthopedic-beds',
    'Orthopedic Beds',
    'أسرّة مريحة ومبطنة',
    'Deep-bolster comfort for cozy indoor naps',
    'أسرّة داعمة ومبطنة لنوم عميق ومريح',
    NULL,
    '{"category": "beds_grooming", "tag": "orthopedic"}'::jsonb,
    NULL,
    'small',
    40,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333305',
    'interactive-toys',
    'Interactive Toys',
    'ألعاب تفاعلية',
    'Playful fetch & chew favorites',
    'ألعاب ممتعة للحركة والتسلية اليومية',
    NULL,
    '{"category": "toys", "tag": "interactive"}'::jsonb,
    NULL,
    'small',
    50,
    true
  ),
  (
    '33333333-3333-4333-8333-333333333306',
    'collars-leashes',
    'Collars & Leashes',
    'الأطواق والمقاود',
    'Cushioned fit with signature paw tags',
    'تصميم مبطن مريح مع ميدالية بصمة الكف',
    NULL,
    '{"category": "collars_leashes"}'::jsonb,
    NULL,
    'small',
    60,
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  title_en = EXCLUDED.title_en,
  title_ar = EXCLUDED.title_ar,
  hook_en = EXCLUDED.hook_en,
  hook_ar = EXCLUDED.hook_ar,
  image_url = COALESCE(public.collections.image_url, EXCLUDED.image_url),
  filter = EXCLUDED.filter,
  href = EXCLUDED.href,
  bento_size = EXCLUDED.bento_size,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- ============================================================================
-- 2. collection_counts() RPC (Respects effective stock & expired holds)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.collection_counts()
RETURNS TABLE (slug text, product_count int)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH expired_holds AS (
    SELECT
      (item ->> 'variant_id')::uuid AS variant_id,
      SUM(GREATEST(0, COALESCE((item ->> 'quantity')::int, 0)))::int AS released_qty
    FROM public.orders o
    CROSS JOIN LATERAL jsonb_array_elements(o.items) AS item
    WHERE o.status = 'awaiting_payment'
      AND o.payment_status = 'pending'
      AND o.expires_at IS NOT NULL
      AND o.expires_at <= now()
      AND NULLIF(item ->> 'variant_id', '') IS NOT NULL
    GROUP BY (item ->> 'variant_id')::uuid
  ),
  in_stock_products AS (
    SELECT DISTINCT p.id, p.category, p.pet_types, p.tags
    FROM public.products p
    JOIN public.product_variants pv ON pv.product_id = p.id
    LEFT JOIN expired_holds eh ON eh.variant_id = pv.id
    WHERE p.is_active = true
      AND (pv.stock_qty + COALESCE(eh.released_qty, 0)) > 0
  )
  SELECT
    c.slug,
    COUNT(isp.id)::int AS product_count
  FROM public.collections c
  LEFT JOIN in_stock_products isp
    ON (NOT (c.filter ? 'category') OR isp.category = c.filter ->> 'category')
    AND (NOT (c.filter ? 'pet_type') OR (c.filter ->> 'pet_type') = ANY(isp.pet_types))
    AND (NOT (c.filter ? 'tag') OR (c.filter ->> 'tag') = ANY(isp.tags))
  WHERE c.is_active = true
  GROUP BY c.slug, c.sort_order
  ORDER BY c.sort_order ASC;
$$;

GRANT EXECUTE ON FUNCTION public.collection_counts() TO anon, authenticated, service_role;

-- ============================================================================
-- 3. pet_tips Table + Seed (Practical comfort & care tips; no medical claims)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pet_tips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_en text NOT NULL,
  title_ar text NOT NULL,
  body_en text NOT NULL,
  body_ar text NOT NULL,
  image_url text NULL,
  cta_label_en text NOT NULL DEFAULT 'Learn More',
  cta_label_ar text NOT NULL DEFAULT 'اعرف المزيد',
  cta_href text NOT NULL DEFAULT '/care-corner',
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_pet_tips_active_sort
  ON public.pet_tips (is_active, sort_order);

ALTER TABLE public.pet_tips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active pet tips" ON public.pet_tips;
CREATE POLICY "Public can view active pet tips"
  ON public.pet_tips
  FOR SELECT
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admin can manage pet tips" ON public.pet_tips;
CREATE POLICY "Admin can manage pet tips"
  ON public.pet_tips
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.pet_tips (
  id,
  title_en,
  title_ar,
  body_en,
  body_ar,
  image_url,
  cta_label_en,
  cta_label_ar,
  cta_href,
  sort_order,
  is_active
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    'Chilly Kuwait winter nights',
    'ليالي الشتاء الباردة في الكويت',
    'Desert evenings and tiled indoor floors cool down fast. A breathable knit layer keeps short-haired pets cozy without overheating.',
    'تبرد ليالي الكويت وأرضيات السيراميك سريعاً، لذا تساعد طبقة محبوكة تسمح بالتهوية في إبقاء أليفك دافئاً ومرتاحاً.',
    '/demo/crops/nordic-cat-closeup.webp',
    'Shop Winter Knits',
    'تسوّق الكنزات الشتوية',
    '/collections/winter-knitwear',
    10,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'Beat summer pavement heat',
    'حماية الكفوف من حرارة الصيف',
    'Test the walkway with the back of your hand for 5 seconds before walks. Shift outings to sunrise or after sunset for comfortable paws.',
    'اختبر حرارة الرصيف بظهر يدك لخمس ثوانٍ قبل المشي، وفضّل أوقات الفجر أو بعد الغروب لراحة أقدام أليفك.',
    '/demo/crops/plush-hood-main.webp',
    'Read Summer Guide',
    'اقرأ دليل الصيف',
    '/care-corner',
    20,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    'Two-finger tape rule for fit',
    'قاعدة الإصبعين للمقاس المثالي',
    'Wrap a soft tape behind the front legs at the widest chest point and leave two fingers of breathing room for easy movement.',
    'قم بقياس أعرض نقطة في الصدر خلف الأرجل الأمامية مع ترك مساحة إصبعين لضمان حرية الحركة والراحة.',
    '/demo/crops/pink-bow-lifestyle.webp',
    'Open Size Calculator',
    'افتح حاسبة المقاسات',
    '/size-guide',
    30,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    'Keeping boutique knits plush',
    'العناية بغسيل الملابس المحبوكة',
    'Turn pearl-accented sweaters inside out, hand wash in cool water with mild detergent, and dry flat away from direct sunlight.',
    'اقلب الكنزات المزينة باللؤلؤ للداخل واغسلها يدوياً بماء بارد ثم جففها مفرودة بعيداً عن الشمس المباشرة.',
    '/demo/crops/pink-bow-main.webp',
    'Shop Pearl Bow Knit',
    'تسوّق كنزة الفيونكة',
    '/product/pink-cable-knit-pearl-bow-sweater',
    40,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    'Chest girth beats weight alone',
    'محيط الصدر أدق من الوزن وحده',
    'Two pets of the same weight can have very different builds. Always match chest and back length before picking between sizes.',
    'قد يختلف شكل جسم حيوانين بنفس الوزن، لذا اعتمد على محيط الصدر وطول الظهر لاختيار المقاس الأنسب دائماً.',
    '/demo/crops/nordic-front.webp',
    'Explore Sizing Tips',
    'تصفح نصائح المقاسات',
    '/size-guide',
    50,
    true
  )
ON CONFLICT (id) DO UPDATE SET
  title_en = EXCLUDED.title_en,
  title_ar = EXCLUDED.title_ar,
  body_en = EXCLUDED.body_en,
  body_ar = EXCLUDED.body_ar,
  image_url = COALESCE(public.pet_tips.image_url, EXCLUDED.image_url),
  cta_label_en = EXCLUDED.cta_label_en,
  cta_label_ar = EXCLUDED.cta_label_ar,
  cta_href = EXCLUDED.cta_href,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- ============================================================================
-- 4. product_media Table (Additional gallery/macro/detail/spin frames only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  kind text NOT NULL
    CHECK (kind IN ('front', 'side', 'back', 'lifestyle', 'macro', 'detail', 'spin_frame')),
  url text NOT NULL,
  alt_en text NOT NULL DEFAULT '',
  alt_ar text NOT NULL DEFAULT '',
  color_hex text NULL,
  variant_id uuid NULL REFERENCES public.product_variants(id) ON DELETE SET NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_media_product_sort
  ON public.product_media (product_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_product_media_product_kind
  ON public.product_media (product_id, kind);

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view product media for active products" ON public.product_media;
CREATE POLICY "Public can view product media for active products"
  ON public.product_media
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.products p
      WHERE p.id = product_media.product_id
        AND (p.is_active = true OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Admin can manage product media" ON public.product_media;
CREATE POLICY "Admin can manage product media"
  ON public.product_media
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 5. products columns (key_spec_en/ar <= 24 chars, bundle_spotlight) + seed backfill
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS key_spec_en text NULL,
  ADD COLUMN IF NOT EXISTS key_spec_ar text NULL,
  ADD COLUMN IF NOT EXISTS bundle_spotlight boolean NOT NULL DEFAULT false;

UPDATE public.products
SET
  key_spec_en = CASE slug
    WHEN 'nordic-fair-isle-knit-sweater' THEN 'Warm acrylic knit'
    WHEN 'pink-cable-knit-pearl-bow-sweater' THEN 'Pearl-knit bow'
    WHEN 'teddy-plush-hooded-harness-coat' THEN 'Built-in D-ring'
    ELSE key_spec_en
  END,
  key_spec_ar = CASE slug
    WHEN 'nordic-fair-isle-knit-sweater' THEN 'حياكة دافئة ناعمة'
    WHEN 'pink-cable-knit-pearl-bow-sweater' THEN 'فيونكة لؤلؤية ناعمة'
    WHEN 'teddy-plush-hooded-harness-coat' THEN 'هارنس وحلقة مدمجة'
    ELSE key_spec_ar
  END,
  bundle_spotlight = CASE
    WHEN slug IN (
      'nordic-fair-isle-knit-sweater',
      'pink-cable-knit-pearl-bow-sweater',
      'teddy-plush-hooded-harness-coat'
    ) THEN true
    ELSE bundle_spotlight
  END
WHERE slug IN (
  'nordic-fair-isle-knit-sweater',
  'pink-cable-knit-pearl-bow-sweater',
  'teddy-plush-hooded-harness-coat'
);

-- Grants matching 0006 baseline (RLS enforces strict access)
GRANT SELECT ON TABLE public.collections, public.pet_tips, public.product_media TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.collections, public.pet_tips, public.product_media TO authenticated;
