-- Pawvia Mobile Conversion & LCP Optimization Backfill (Idempotent)
-- Replaces multi-angle collage JSON crop metadata on seeded demo products with
-- pre-cropped single-angle WebP derivatives under /demo/crops/.

UPDATE public.products
SET images = '{
  "main": "/demo/crops/nordic-front.webp",
  "front": "/demo/crops/nordic-front.webp",
  "side": "/demo/crops/nordic-side.webp",
  "back": "/demo/crops/nordic-back.webp",
  "lifestyle": [
    "/demo/crops/hero-cat.webp",
    "/demo/crops/nordic-cat-closeup.webp"
  ]
}'::jsonb
WHERE slug = 'nordic-fair-isle-knit-sweater';

UPDATE public.products
SET images = '{
  "main": "/demo/crops/pink-bow-main.webp",
  "front": "/demo/crops/pink-bow-front.webp",
  "back": "/demo/crops/pink-bow-back.webp",
  "lifestyle": [
    "/demo/crops/pink-bow-lifestyle.webp"
  ]
}'::jsonb
WHERE slug = 'pink-cable-knit-pearl-bow-sweater';

UPDATE public.products
SET images = '{
  "main": "/demo/crops/plush-hood-main.webp",
  "front": "/demo/crops/plush-hood-front.webp",
  "side": "/demo/crops/plush-hood-main.webp",
  "back": "/demo/crops/plush-hood-back.webp",
  "lifestyle": [
    "/demo/crops/plush-hood-main.webp",
    "/demo/crops/plush-hood-front.webp",
    "/demo/crops/plush-hood-back.webp"
  ]
}'::jsonb
WHERE slug = 'teddy-plush-hooded-harness-coat';
