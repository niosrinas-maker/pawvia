PAWVIA — MASTER ARCHITECTURAL SPEC & DESIGN SYSTEM
This document is the single source of truth for every phase.

FIRST-MESSAGE INSTRUCTION
Do NOT write application code yet. Only:
(1) Save this entire document verbatim to docs/PAWVIA_MASTER_SPEC.md and register it as workspace rules/context if the IDE supports that.
(2) Produce a concise Implementation Plan artifact covering Phases 1-5 (section 12).
(3) List assumptions and open questions in at most 10 bullets.
Then stop and wait for the Phase 1 prompt. Every later phase must begin by re-reading docs/PAWVIA_MASTER_SPEC.md.

1. PRODUCT
Pawvia ("Happy Pets ♥ Happier You") is a commercial, production-grade pet accessories online shop. Primary launch market: Kuwait (existing loyal customers plus new online shoppers). Languages: English and Arabic with full RTL mirroring. Currency: Kuwaiti Dinar, ALWAYS 3 decimals (EN: "4.500 KWD", AR: "4.500 د.ك"). The owner runs the store from a built-in /admin panel with no coding.

2. BRAND IDENTITY (derived from the supplied logo and photos)
- Logo (_assets/brand/pawvia-logo.jpg): a circular badge with a golden retriever in sunglasses and a paw-print bandana, a fluffy cat in round gold sunglasses and a pink hoodie, over soft pink hearts; chocolate-brown chunky rounded wordmark whose "P" contains a paw print; five category icons (Collars & Leashes, Toys, Bowls, Clothing, More Accessories); a pink brush-stroke "Online Shop" ribbon. Brand motifs to reuse: circular badge, paw-in-letter, hearts, brush-stroke ribbon, paw prints.
- Logo usage: the full badge is too detailed for small sizes. Use it in the hero/footer/about/loading screen. Build a reusable <PawviaWordmark /> SVG component (paw-glyph "P" plus "awvia" in the display font, chocolate) for the header. Generate favicon/app icons from a paw glyph.
- Voice: warm, playful, boutique-premium, never childish-cheap. Short friendly microcopy.
- Photography styles supported: clean studio flat-lays (front/side/back) and lifestyle pet-wearing shots (dogs and cats in knit sweaters, plush hooded coats).

3. DESIGN TOKENS (CSS variables mapped into the Tailwind theme)
--cream #FAF6F0 (page background)
--espresso #3B2318 (primary text, primary button background, headings; aliased by --chocolate)
--rose #D89AA5 (brand accent, secondary buttons, highlights; aliased by --blush)
--gold #C9A24B (decorative accents/hairlines/borders ONLY — NEVER used as text)
--blush-deep #D9566E (accent text/icons/borders; use white text on it only for large bold text)
--chocolate-soft #7A5547 (secondary text)
--peach #FDE8E4 (soft sections, chips, stage backgrounds)
--white #FFFFFF (cards)
Semantic: success #5E9E6E, warning #E0A03A, danger #C0392B.
Rules: primary CTA = espresso background + cream text; secondary CTA = rose background + espresso text; espresso on cream or rose passes WCAG AA; NEVER put white text on --rose (about 2.3:1), and NEVER use --gold as text. All text must meet WCAG AA.
Shape and depth: card radius 24px, input radius 14px, buttons fully pill-shaped; warm tinted shadows rgba(74,39,27,0.08 to 0.16); generous whitespace; subtle paw-print pattern used sparingly as section texture.
Typography (next/font/google, per-locale CSS variables):
- EN display: Fredoka (500-700). EN body: Nunito (400-800). Accent script (ribbons, tagline flourishes, used sparingly): Pacifico.
- AR display: Cairo (600-800). AR body: Tajawal (400-700).
Motion: Framer Motion springs, 200-400ms, staggered reveals; honor prefers-reduced-motion everywhere.
Core components to build as a shared UI kit: Button (primary/secondary/ghost/icon), Badge (Sale/New/Best Seller/Low Stock), Chip, Input/Select/Textarea, Modal/Drawer/BottomSheet, Toast, Skeleton, Tabs/SegmentedControl, Slider, Swatch, Price (handles sale/original, KWD formatting), RatingStars, EmptyState, ProductCard, TrustBar.
UX patterns to adapt (do NOT copy visuals or text):
- Petzone.com: Kuwait-first structure, fast category navigation, KWD prices, bilingual EN/AR, delivery clarity, trust badges.
- Dogman.se: clean Scandinavian hierarchy, attractive campaign/discount banners, care guides, membership perks, high-variety browsing.
- WebPetMart.com: clear commercial layout, quick-add cards, structured filters, smooth cart-to-checkout.

4. TECH STACK
Next.js (latest stable, App Router), React, TypeScript (strict), Tailwind CSS, Three.js + @react-three/fiber + @react-three/drei, Framer Motion, Zustand (persisted cart/wishlist), @supabase/supabase-js (primary client; @supabase/ssr is allowed ONLY for cookie-based session handling in middleware/server code for /admin and account pages), next-intl for i18n, zod + react-hook-form for validation, browser-image-compression for uploads, lucide-react icons, Vitest + Playwright for tests. No other heavy dependencies without justification.

5. ENVIRONMENT VARIABLES
Public: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_WHATSAPP_NUMBER (digits only with country code, e.g. 965XXXXXXXX). Optional: NEXT_PUBLIC_SITE_URL (default http://localhost:3000).
Server-only, optional until Phase 4: PAYMENT_PROVIDER (tap | myfatoorah | mock), TAP_SECRET_KEY, MYFATOORAH_API_KEY, PAYMENT_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY (used ONLY inside the payment webhook route handler).
Reference public vars statically (process.env.NEXT_PUBLIC_X) so Next inlines them. Validate with zod in lib/env.ts and show a friendly setup-error screen if a required var is missing. Provide .env.example. NEVER expose any secret through a NEXT_PUBLIC_ variable. .env.local must be git-ignored.

6. DATABASE (PostgreSQL on the existing Supabase project; migrations live in supabase/migrations as idempotent SQL)
Core tables (exact names, do not rename or drop):
- products: id uuid pk, slug text unique, name_en, name_ar, description_en, description_ar, category text (clothing | collars_leashes | toys | bowls_feeders | beds_grooming | accessories), pet_types text[] (dog | cat | bird | small_pet), price_kwd numeric(10,3), sale_price_kwd numeric(10,3) null, sku text unique, images jsonb, model_3d_url text null, animation_config jsonb, tags text[], bundle_with uuid[] default '{}', bundle_discount_percent int default 15, is_new bool, is_best_seller bool, is_featured bool, is_active bool default true, created_at, updated_at.
  images shape: { main, front?, side?, back?, lifestyle?: [] } where each entry is either a URL string or { url, crop?: {x,y,w,h} } with crop values normalized 0-1. Crops let ONE collage photo serve several angles.
  animation_config shape: { version: 1, preset: "levitation" | "turntable" | "tilt_parallax" | "flip_reveal" | "sparkle_aura" | "glb_viewer", speed: "slow" | "medium" | "fast", autoPlay: boolean, stage: "warm_cream" | "soft_pink" | "minimal_white", intensity: 0-100 }.
- product_variants: id, product_id fk (cascade), size (XS | S | M | L | XL), color_name, color_hex, stock_qty int, sku unique, low_stock_threshold int default 3.
- orders: id, order_number text unique (PV-YYYYMMDD-####), user_id null, customer_name, phone, email, governorate, area, block, street, avenue, house_building, floor_flat, paci_number, map_lat, map_lng, delivery_type, delivery_slot, payment_method (knet | apple_pay | card | cod | whatsapp), payment_status (pending | paid | failed | refunded), status (pending | packed | out_for_delivery | delivered | cancelled), items jsonb (snapshot of lines), subtotal_kwd, discount_kwd, delivery_fee_kwd, credit_used_kwd, total_kwd (all numeric(10,3)), coupon_code, notes, gateway_ref, created_at.
- pet_profiles: id, user_id, name, species, breed, birthday, weight_kg, chest_cm, back_length_cm, neck_cm, recommended_size, photo_url, created_at.
- coupons: id, code unique, type (percent | fixed), value, min_order_kwd, max_uses, uses_count, per_customer_limit, starts_at, expires_at, is_active. Pre-seeded with PAWVIAVIP (10 percent, active; owner can edit).
- reviews: id, product_id, user_id, author_name, rating 1-5, title, body, pet_name, pet_photo_urls text[], is_verified_purchase, status (pending | approved | rejected), created_at.
Additive supporting tables are allowed ONLY for these features: banners, care_articles, referrals, store_credit_ledger. Do not add other tables without need.
Storage: public bucket "product-images" (product photos under products/{id}/..., review photos under reviews/{user_id}/...) and public bucket "models-3d" (.glb/.gltf).
Admin identity: Supabase Auth email/password; admin = JWT app_metadata.role == 'admin'. Create SQL helper is_admin(). Enforce admin in BOTH Next.js middleware and RLS policies; UI hiding is never the security boundary.

7. ROUTING & STRUCTURE
- Two root layouts via route groups: src/app/(store)/[locale]/... (EN/AR storefront with next-intl; URLs /en/... and /ar/...) and src/app/(admin)/admin/... (English-first, mobile-friendly). i18n middleware must exclude /admin, /api, /_next, static files.
- Other folders: src/components/{ui,layout,home,product,cart,checkout,account,reviews,three,admin}, src/lib/{supabase,env,config,format,kuwait,pricing,size-guide,whatsapp,payments,demo-data}, src/store, src/messages/{en,ar}.json, supabase/migrations, public/{brand,demo}.
- All user-facing strings live in messages/en.json and messages/ar.json (no hardcoded UI strings). Database content uses *_en / *_ar columns.

8. i18n / RTL RULES
- <html lang dir> set per locale; use Tailwind logical utilities (ms-/me-/ps-/pe-/start-/end-/text-start) instead of left/right; flip directional icons and carousel/Framer Motion x-offsets in RTL.
- Format money with Intl.NumberFormat using a locale with latin digits (e.g. "ar-KW-u-nu-latn") and exactly 3 fraction digits. Phone input uses +965 and 8 digits.
- Language switcher preserves the current path. Every page has hreflang alternates.

9. 3D & PERFORMANCE ENGINEERING RULES
- Implement getRenderTier(): "high" | "medium" | "static" using WebGL availability, hardwareConcurrency, deviceMemory, Save-Data, prefers-reduced-motion and viewport width. "static" renders a polished non-WebGL fallback (Framer Motion/CSS) with the same composition.
- All R3F code is lazy-loaded (next/dynamic, ssr:false), mounted after idle (requestIdleCallback with fallback), wrapped in Suspense with a poster/skeleton, and fades in. LCP content (headline, CTA, poster) is plain HTML/CSS and never waits for WebGL.
- Canvas rules: dpr capped (desktop 1.5, mobile 1.25), antialias only on high tier, no post-processing on medium, shadows only on high, no external HDRI downloads (use drei Lightformers/Environment children), procedural geometry preferred over large assets, geometry/material/texture disposal on unmount, pause rendering when the tab is hidden or the canvas is off-screen (IntersectionObserver + frameloop control), PerformanceMonitor to downgrade quality at sustained low FPS.
- Mobile tilt via DeviceOrientation requires a user-gesture permission request on iOS; fall back to touch/pointer tilt.
- Budgets: CLS < 0.1; landing JS excluding the 3D chunk <= 200 KB gzipped; target smooth 60fps on mid-range devices, graceful 30fps floor on low-end.

10. SECURITY RULES
- RLS enabled on every table with least-privilege policies. Never trust client-calculated prices: orders are created through a SECURITY DEFINER RPC that recomputes totals from database prices, validates stock and coupons.
- Validate every upload (mime, extension, size) client- and server-side. Never render user HTML; sanitize markdown.
- No secrets in client bundles. Rate-limit-sensitive actions (coupon validation, review submit) via RPC checks.

11. ACCESSIBILITY & CODE QUALITY
- WCAG AA, visible focus rings, full keyboard operation (3D viewers support arrow-key rotation), aria labels, alt text from product names, reduced-motion support.
- TypeScript strict with zero errors, ESLint clean, no "any", small focused components, zod schemas at boundaries, meaningful README, conventional commits.

12. PHASES
Phase 1: setup, Supabase connection, design system, EN/AR RTL, 3D hero landing.
Phase 2: catalog, filters, size guide, interactive 3D product detail (all six animation presets), demo data.
Phase 3: secure admin panel, multi-angle uploader, 3D Animation Studio with live preview.
Phase 4: cart, Kuwait checkout and payments architecture, WhatsApp ordering, accounts and pet profiles, reviews, VIP/referral, bundles, Care Corner.
Phase 5: QA, performance and hardening.
After each phase: run typecheck, lint and build; verify in the integrated browser if available; attach screenshots as artifacts; report what was done, what to verify manually, and any known issues.
