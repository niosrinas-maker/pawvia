# Pawvia — Happy Pets ♥ Happier You

Commercial bilingual (English & Arabic RTL) pet accessories online shop for Kuwait, built with Next.js App Router, TypeScript (strict), Tailwind CSS, Supabase, `next-intl`, Framer Motion, and React Three Fiber.

## 1. Prerequisites

- Node.js 20+ (LTS) and `npm`
- A Supabase project

## 2. Environment Setup

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Fill in the required public variables in `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — your Supabase anon/public key
   - `NEXT_PUBLIC_WHATSAPP_NUMBER` — digits only with country code (e.g. `965XXXXXXXX`)
   - `NEXT_PUBLIC_SITE_URL` — optional (defaults to `http://localhost:3000`)
   - `NEXT_PUBLIC_SHOW_DEMO` — optional (`false` by default; set `"true"` only in local/staging preview to display placeholder-image demo items and demo badges)
   - `NEXT_PUBLIC_INSTAGRAM_URL` — optional public Instagram profile URL (icon stays hidden when unset)

> **Security note:** `.env.local` is git-ignored. Never prefix server secrets (`SUPABASE_SERVICE_ROLE_KEY`, payment keys) with `NEXT_PUBLIC_`.

## 3. Supabase Database Migrations, Admin Role & Realtime

1. Open your Supabase Dashboard → **SQL Editor**.
2. Paste and run the migrations in order (all idempotent):
   - [`supabase/migrations/0001_pawvia_core.sql`](./supabase/migrations/0001_pawvia_core.sql) — core tables, RLS policies, storage buckets (`product-images`, `models-3d`), `is_admin()`, and `PAWVIAVIP` coupon.
   - [`supabase/migrations/0002_seed_demo.sql`](./supabase/migrations/0002_seed_demo.sql) — optional 12 `demo`-tagged products and `XS`–`XL` variants.
   - [`supabase/migrations/0003_admin_support.sql`](./supabase/migrations/0003_admin_support.sql) — `banners` table + RLS, and admin-only `SECURITY DEFINER` RPCs (`admin_low_stock()`, `admin_customer_summary()`).
   - [`supabase/migrations/0004_commerce.sql`](./supabase/migrations/0004_commerce.sql) — `store_credit_ledger`, `create_order` RPC, `validate_coupon` RPC, `my_orders` RPC, and `get_order_public` RPC.
   - [`supabase/migrations/0005_growth.sql`](./supabase/migrations/0005_growth.sql) — pet photo storage policy, `submit_review` RPC, `referrals` + delivered-order credit trigger, `admin_generate_birthday_coupons` RPC, and `care_articles` table + 3 seeded bilingual guides.
   - [`supabase/migrations/0006_grants_and_hardening.sql`](./supabase/migrations/0006_grants_and_hardening.sql) — baseline `public` schema, table, and sequence grants for `anon` and `authenticated` (with RLS remaining the strict row-level boundary).
   - [`supabase/migrations/0007_launch_readiness.sql`](./supabase/migrations/0007_launch_readiness.sql) — `product_rating_summary` SQL view over approved reviews, `products.size_chart` column, and category-flexible `product_variants.size` constraint.
   - [`supabase/migrations/0008_mobile_lcp_and_crops.sql`](./supabase/migrations/0008_mobile_lcp_and_crops.sql) — updates seeded hero demo products to single-angle pre-cropped WebP derivatives under `public/demo/crops/`.
   - [`supabase/migrations/0009_arabic_copy_fixes.sql`](./supabase/migrations/0009_arabic_copy_fixes.sql) — updates seeded Arabic product names/descriptions per [`docs/AR_GLOSSARY.md`](./docs/AR_GLOSSARY.md).
   - [`supabase/migrations/0010_payments_and_order_hardening.sql`](./supabase/migrations/0010_payments_and_order_hardening.sql) — 15-minute `awaiting_payment` stock holds (`expires_at`, `release_expired_order_holds()`), random `public_token` order lookup + IP/phone rate limiting, `payment_events` raw webhook audit log, non-stackable & capped coupons + 35% global margin cap, COD 0.005 KWD rounding, and first-time COD helper.
   - [`supabase/migrations/0011_reliable_stock_holds.sql`](./supabase/migrations/0011_reliable_stock_holds.sql) — idempotent `release_expired_holds()` (`service_role`/`postgres`-only `SECURITY DEFINER`), read-only `get_effective_variant_stock()` for PDP/catalog/cart lazy availability, lazy release inside `create_order()`, and guarded 5-minute `pg_cron` scheduling.
   - [`supabase/migrations/0012_v2_home.sql`](./supabase/migrations/0012_v2_home.sql) — `collections` table + 6 seeded bilingual tiles, `collection_counts()` RPC (respecting expired payment holds), `pet_tips` table + 5 seeded tips, `product_media` table, and `products.key_spec_en`/`key_spec_ar`/`bundle_spotlight`.
   - [`supabase/migrations/0013_v2_pdp.sql`](./supabase/migrations/0013_v2_pdp.sql) — `products` benefits/materials/care/express/subscription/rewards fields, `product_variants` dimensions & variant pricing + flexible uniqueness tuple, `store_settings`, `breeds` (25 Kuwait dog/cat breeds), `reward_points_ledger` + `my_reward_balance` + `redeem_points()`, `subscriptions` + owner RPCs, and extended `create_order()`.
   - [`supabase/migrations/0014_v2_admin.sql`](./supabase/migrations/0014_v2_admin.sql) — explicit storage RLS for `products/{id}/media/**`, `products/{id}/spin/**`, `collections/**`, and `tips/**`, `is_admin()` write policies across all v2 tables, `products.model_3d_url`, and admin-only `admin_subscription_summary()` RPC.
   - [`supabase/migrations/0015_admin_bulk_import.sql`](./supabase/migrations/0015_admin_bulk_import.sql) — sets `products.images` default to `{}` for photo-less drafts and adds the transactional `admin_bulk_import_products(payload jsonb)` `SECURITY DEFINER` RPC.
   - [`supabase/migrations/0016_admin_bulk_import_v2.sql`](./supabase/migrations/0016_admin_bulk_import_v2.sql) — adds `products.photo_prefix`, `product_variants.updated_at` trigger, admin-only `import_batches` / `import_changes` audit tables, extended `admin_bulk_import_products(payload jsonb)` with safe update modes & stale-row conflict checks, and transactional `admin_undo_import_batch(p_batch_id uuid)`.
   - **Enable `pg_cron` in Supabase**: In **Supabase Dashboard → Database → Extensions**, enable **`pg_cron`** before (or after re-running) `0011_reliable_stock_holds.sql` so expired 15-minute payment holds release every 5 minutes inside Postgres regardless of hosting cron limits.
3. **Grant the `admin` role** to an existing Supabase Auth user (create the user in Supabase Authentication → Users first, then run):
   ```sql
   UPDATE auth.users
   SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
   WHERE email = 'owner@example.com';
   ```
   The user must sign out and sign back in at `/admin/login` so the refreshed JWT contains `app_metadata.role = 'admin'`.
4. **Enable Supabase Realtime for Orders**:
   - In Supabase Dashboard → **Database → Publications** (or **Table Editor → orders → Realtime**), toggle **Realtime** ON for `public.orders` so `/admin/orders` receives live toast notifications for new orders.
5. **Supabase Storage Buckets (`product-images` & `models-3d`)**:
   - Migration `0001_pawvia_core.sql` + `0005_growth.sql` creates public read policies and restricts writes: admins can upload to `products/{id}/`, `banners/`, and `models-3d/{id}/`; signed-in customers can upload only images under `reviews/{uid}/` and `pets/{uid}/` (max 5 MB compressed WebP for images, 15 MB for `.glb`/`.gltf` models).
6. **Scheduled Birthday Coupons (Optional Cron Stub)**:
   - Admin can click **Generate Birthday Coupons** in `/admin/coupons` anytime, or schedule a monthly Supabase `pg_cron` job on the 1st of each month calling `SELECT public.admin_generate_birthday_coupons();` (or an Edge Function calling the RPC with an admin service session).

## 4. Going Live with Payments (KNET / Apple Pay / Cards)

The payment layer (`src/lib/payments/`) defaults to `PAYMENT_PROVIDER=mock` so checkout, success, and failure recovery can be tested safely before obtaining live merchant credentials.

To go live with **Tap Payments** or **MyFatoorah**:
1. Note that in `NODE_ENV=production`, if `PAYMENT_PROVIDER=mock` or gateway keys are missing, Pawvia automatically hides KNET/Apple Pay/Card options in checkout and returns `503` from `/api/payments/create` (Cash on Delivery and WhatsApp ordering remain available). Check `/admin` → **Payments & Go-Live Health** anytime.
2. Obtain merchant API credentials and configure the following server-only environment variables (never prefix with `NEXT_PUBLIC_`):
   - `PAYMENT_PROVIDER=tap` (or `myfatoorah`)
   - `TAP_SECRET_KEY=...` (or `MYFATOORAH_API_KEY=...`)
   - `PAYMENT_WEBHOOK_SECRET=...` (required — webhooks fail closed if missing)
   - `SUPABASE_SERVICE_ROLE_KEY=...` (used inside `/api/payments/webhook` and `/api/cron/release-expired-holds`)
   - `CRON_SECRET=...` (used by `vercel.json` daily backup cron `0 3 * * *` on `/api/cron/release-expired-holds`; primary 5-minute release runs via Supabase `pg_cron` + lazy release on PDP/cart/`create_order`)
   - Optional telemetry & COD OTP: `SENTRY_DSN`, `NEXT_PUBLIC_COD_OTP_ENABLED=true`, `NEXT_PUBLIC_COD_OTP_THRESHOLD_KWD=20`, `COD_OTP_PROVIDER=whatsapp|mock`, `COD_OTP_SECRET`.
3. Register your webhook endpoint URL in your gateway dashboard:
   - `https://<your-domain>/api/payments/webhook`
4. **Apple Pay Domain Verification**:
   - In Tap / MyFatoorah merchant settings, register your production domain and place the gateway's `apple-developer-merchantid-domain-association` verification file under `public/.well-known/`.
5. **Transactional Email Service**:
   - `src/lib/email/index.ts` defines `TransactionalEmailService` (`NoopTransactionalEmailService` placeholder). Wire Resend/Postmark/SES there when ready to send order confirmation emails.
6. **Subscriptions & Future Recurring Billing**:
   - Subscribe & Save schedules orders inside `public.subscriptions` with WhatsApp pre-dispatch confirmations and does **not** automatically charge stored payment instruments. Before building automated recurring charges later, verify merchant gateway card tokenization support (note that Kuwait KNET debit does not support unprompted merchant-initiated auto-charges).

## 5. Adding Products, 3D Presets & Replacing Demo Data

### Adding Products & Choosing 3D Animation Presets (`/admin/products`)
1. Sign in at `/admin/login` with an `admin` account and navigate to **Products → Add Product**.
2. Fill bilingual EN/AR titles, descriptions, category, pet types, KWD pricing (`3` decimals), and variants (`XS`–`XL` + color swatches).
3. Upload studio flat-lays (`Main`, `Front`, `Side`, `Back`) and on-pet lifestyle photos (client-compressed WebP), or use **Crop** (`{x, y, w, h}`) to slice a single collage into separate angle views.
4. In the **3D Animation Studio** panel, select one of the six presets with live phone/desktop preview:
   - `levitation` — best for single studio shots / placeholders (gentle float + contact shadow).
   - `turntable` — best when you have `Front` + `Side` + `Back` angles (drag/arrow-key spin).
   - `tilt_parallax` — interactive cursor/gyro tilt with specular sheen (great for coats & apparel).
   - `flip_reveal` — studio-to-on-pet flip card (requires a studio photo + lifestyle photo).
   - `sparkle_aura` — floating particle aura (great for collars, tags, and gift items).
   - `glb_viewer` — full R3F orbit viewer (requires uploading a `.glb` / `.gltf` model).

### Replacing Demo Data
- Demo items in Supabase carry the `"demo"` tag from `0002_seed_demo.sql`. Once your real products are active in `/admin/products`, deactivate or delete the demo rows (`DELETE FROM public.products WHERE 'demo' = ANY(tags);`) and deactivate/replace demo images under `public/demo/`.
- Note: `src/lib/demo-data.ts` serves as a development/fallback fixture when Supabase `products` has zero rows or env vars are missing; once live products exist in Supabase, real rows automatically take over.

## 6. Placeholders to Replace Checklist

Before announcing launch, verify and replace all placeholder values:
- [ ] **Product Prices & Demo Catalog**: Replace `"demo"` catalog prices (`0002_seed_demo.sql`, `src/lib/demo-data.ts`) and add real SKU inventory in `/admin/products`.
- [ ] **Delivery Fees & Cutoffs**: Update `standardDeliveryFeeKwd`, `freeDeliveryThresholdKwd`, `expressDeliveryFeeKwd`, and `expressCutoffHourKuwait` in [`src/lib/config.ts`](./src/lib/config.ts) and [`supabase/migrations/0004_commerce.sql`](./supabase/migrations/0004_commerce.sql).
- [ ] **Smart Size Guide Tables**: Replace placeholder dog/cat measurements in [`src/lib/size-guide/index.ts`](./src/lib/size-guide/index.ts) with supplier garment specs.
- [ ] **Arabic Copy Review**: Native Kuwaiti-speaker confirmation of Modern Standard Arabic strings (`src/messages/ar.json`), including the PDP magnifier zoom & fullscreen lightbox strings (`hoverToZoom`, `tapToExpand`, `openFullscreen`, `resetZoom`, `prevImage`, `nextImage`, `imageCounter`), terminology in [`docs/AR_GLOSSARY.md`](./docs/AR_GLOSSARY.md), `BRAND_NAME_AR` transliteration (`بافيا` vs `باوفيا` in [`src/lib/config.ts`](./src/lib/config.ts)), seeded demo products, Care Corner articles (`0005_growth.sql`, `0009_arabic_copy_fixes.sql`), and V2 `collections` hooks + `pet_tips` cards (`0012_v2_home.sql`).
- [ ] **Coupons & Rewards**: Review or adjust `PAWVIAVIP` (`10%`), minimum order rules, and `referralRewardKwd` (`1.000 KWD`) in `/admin/coupons` and [`src/lib/config.ts`](./src/lib/config.ts).
- [ ] **WhatsApp Number**: Set production `NEXT_PUBLIC_WHATSAPP_NUMBER` (digits only, e.g., `965XXXXXXXX`) in deployment env vars.
- [ ] **Kuwait Governorates & Areas**: Review coverage list in [`src/lib/kuwait.ts`](./src/lib/kuwait.ts).

## 7. Deployment Notes (Vercel)

1. Push the repository to GitHub/GitLab and import it in **Vercel** (Framework Preset: Next.js).
   > **Vercel Plan Note (Hobby vs. Pro):** Vercel's **Hobby** tier is restricted to **non-commercial** use and limits cron schedules to once per day (`0 3 * * *` in `vercel.json` as a daily backup). For commercial launch on **Vercel Pro**, you may restore `vercel.json`'s `/api/cron/release-expired-holds` schedule back to `*/5 * * * *` alongside Supabase `pg_cron` and storefront lazy release.
2. In **Vercel Project Settings → Environment Variables**, configure:
   - Public (`Production` + `Preview`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_SITE_URL` (e.g., `https://pawvia.kw`).
   - Server-only (`Production` only if keeping previews mocked): `PAYMENT_PROVIDER`, `TAP_SECRET_KEY` / `MYFATOORAH_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
3. Add your production domain to **Supabase Authentication → URL Configuration** (`Site URL` + `Redirect URLs`) so magic links and account auth redirect cleanly.
4. Register `https://<your-domain>/api/payments/webhook` in Tap / MyFatoorah and complete Apple Pay domain verification under `public/.well-known/`.

## 8. Install, Run & Verification Scripts

```bash
npm install
npm run dev
```

Open:
- English storefront: [http://localhost:3000/en](http://localhost:3000/en)
- Arabic RTL storefront: [http://localhost:3000/ar](http://localhost:3000/ar)
- Cart & Checkout: [http://localhost:3000/en/cart](http://localhost:3000/en/cart), [http://localhost:3000/en/checkout](http://localhost:3000/en/checkout)
- Care Corner & VIP: [http://localhost:3000/en/care-corner](http://localhost:3000/en/care-corner), [http://localhost:3000/en/vip](http://localhost:3000/en/vip)
- Admin Console: [http://localhost:3000/admin](http://localhost:3000/admin)

Verification commands (`npm run test` runs both Vitest unit tests and the Playwright E2E smoke suite):

```bash
npm run typecheck
npm run lint
npm run test
npm run test:unit
npm run test:e2e
npm run build
```

### Running Live-Admin Playwright E2E Tests (Staging Only)

> **Never point E2E admin credentials at your production Supabase project.** Always use a separate **staging** Supabase project seeded with migrations `0001`–`0016` and an admin user (`app_metadata.role = "admin"`).

```powershell
$env:E2E_ADMIN_EMAIL="staging-admin@example.com"
$env:E2E_ADMIN_PASSWORD="your-staging-password"
$env:E2E_FRESH_SERVER="1"
npm run test:e2e
```

When set, Playwright enables the authenticated admin E2E flows (including `/admin/orders`, `/admin/products/new`, `/admin/products/[id]` SSR smoke checks, bulk CSV import, bulk photo import, and export/undo).
