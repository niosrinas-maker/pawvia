# Pawvia — Production PDP TTFB Audit, Safe Optimization & Security Header Review

- **Branch:** `perf/pdp-ttfb-audit` (branched off `main` at `c570a56`; left **uncommitted** for review; no push, merge, or production deploy)
- **Target Route:** `/[locale]/product/[slug]` (tested with `/en/product/nordic-fair-isle-knit-sweater` and `/ar/product/nordic-fair-isle-knit-sweater`)
- **Framework:** Next.js `16.5.1` (App Router, Turbopack), React `19.3.1`, `@supabase/supabase-js` + `@supabase/ssr`
- **Live Target Inspected (read-only `curl`):** `https://pawvia-bice.vercel.app/en/product/nordic-fair-isle-knit-sweater`

---

## 1. Actual TTFB Bottleneck (Cold vs. Warm, Live vs. Local)

### Live Production (`https://pawvia-bice.vercel.app/en/product/nordic-fair-isle-knit-sweater`)
5 sequential read-only `curl` requests (no writes, no spam):

| Req | DNS | TCP | TLS | TTFB (`time_starttransfer`) | Total | Status | Size |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| #1 (cold) | `0.052s` | `2.304s` | `2.431s` | **`7.436s`** | `7.887s` | `200` | `163,953 B` |
| #2 (warm) | `0.127s` | `0.129s` | `0.345s` | **`2.015s`** | `2.619s` | `200` | `163,953 B` |
| #3 (warm) | `0.026s` | `0.065s` | `0.166s` | **`2.386s`** | `2.879s` | `200` | `163,953 B` |
| #4 (warm) | `0.052s` | `0.076s` | `0.182s` | **`1.899s`** | `2.411s` | `200` | `163,953 B` |
| #5 (warm) | `0.024s` | `0.070s` | `0.177s` | **`1.898s`** | `2.346s` | `200` | `163,953 B` |

- **Live warm avg TTFB:** **`2.050s`** (matches the reported `~2.07s` PageSpeed figure).
- **Live response headers explaining why edge cache is bypassed:**
  - `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`
  - `X-Vercel-Cache: MISS`
  - `X-Vercel-Id: bom1::iad1::wrj7p-1798564241161-1c37b222a6bd`
- **Cold-start & region separation:**
  - `bom1` (Mumbai Edge PoP) routes dynamically to the serverless function executing in **`iad1` (US East — Washington, D.C.)**. `vercel.json` specifies **no** `regions` field (only the daily backup cron `/api/cron/release-expired-holds`).
  - Supabase endpoint headers (`cf-ray: ...-CNN`, `sb-gateway-version: 1`) confirm requests transit Cloudflare in front of `cimfifkzybzhjkomavmx.supabase.co`. Exact Supabase database region is configured in the Supabase dashboard (not exposed in HTTP headers); co-locating the Vercel function region with the Supabase DB region (and nearer Kuwait shoppers, e.g., `dxb1` / `fra1` depending on Supabase project region and Vercel plan) is a separate high-leverage infra step.
  - Because `await cookies()` runs on every PDP request, **every anonymous visitor** misses Vercel's Edge Cache and executes the serverless function in `iad1`, paying `Edge → iad1 → Supabase` RTT multiplied by every sequential DB call.

### Local Production Build (`npm run build` + `next start -p 3098`)
5 sequential requests measured before and after this branch's changes (same host, same Supabase project):

| Metric | Baseline (Before) | Optimized (After) | Delta |
| :--- | :---: | :---: | :---: |
| Cold TTFB (req #1) | `4,436.6 ms` | **`2,149.5 ms`** | **`-2,287.1 ms` (`-51.6%`)** |
| Warm req #2 | `704.2 ms` | `242.3 ms` | `-461.9 ms` (`-65.6%`) |
| Warm req #3 | `824.6 ms` | `610.3 ms` | `-214.3 ms` (`-26.0%`) |
| Warm req #4 | `675.9 ms` | `241.2 ms` | `-434.7 ms` (`-64.3%`) |
| Warm req #5 | `658.2 ms` | `356.0 ms` | `-302.2 ms` (`-45.9%`) |
| **Warm avg TTFB (#2–#5)** | **`715.7 ms`** | **`362.4 ms`** | **`-353.3 ms` (`-49.4%`)** |
| **Best warm TTFB** | `658.2 ms` | **`241.2 ms`** | **`-417.0 ms` (`-63.4%`)** |
| `Cache-Control` | `private, no-cache, no-store...` | `private, no-cache, no-store...` | Unchanged (intentionally keeps live stock + auth-cookie check) |

---

## 2. Database Query Analysis (Duplicates, Waterfalls & Auth Overhead)

Inspecting `src/app/(store)/[locale]/product/[slug]/page.tsx`, `src/app/(store)/[locale]/layout.tsx`, and all `src/lib/supabase/*` helpers revealed **3 concrete query inefficiencies** accounting for ~2 extra sequential Supabase round-trips per warm anonymous PDP request (~`350–450 ms` locally, magnified on cross-region live traffic):

1. **Duplicate `getProductBySlug(slug)` + duplicate live `get_effective_variant_stock` RPC:**
   - `generateMetadata()` called `getProductBySlug(slug)` (firing `reconcileExpiredHoldsOnProducts()` → RPC #1) solely to read product title/description.
   - `ProductDetailPage()` called `getProductBySlug(slug)` **a second time** in the same request (firing RPC #2).
   - **Fix:** Added `React.cache()`-wrapped `getProductMetadataBySlug(slug)` (NO live stock RPC) for `generateMetadata()` and wrapped `getProductBySlug(slug)` in `React.cache()` so the live stock RPC runs **at most once** per request.

2. **Redundant `product_rating_summary` query on every zero-review product:**
   - `attachRatingSummaries()` sets `rating_summary: summaries[product.id] ?? null` when a product has zero approved reviews.
   - `page.tsx` checked `product.rating_summary ? ... : await getProductRatingSummaries([product.id])`. Because `null` is falsy, **every zero-review product fired an extra uncached Supabase query** even though `fetchProductBySlugUncached()` had already checked `product_rating_summary`.
   - **Fix:** Only call `getProductRatingSummaries([baseProduct.id])` when `meta.source === "supabase" && baseProduct.rating_summary === undefined`.

3. **Sequential `await` waterfall & missing `React.cache()` deduplication:**
   - `ProductDetailPage()` awaited `getCachedApprovedReviews(product.id)`, then `cookies()` / auth / `my_reward_balance`, then `pet_profiles`, then `getProductRatingSummaries` sequentially.
   - `StoreLocaleLayout` and `ProductDetailPage` both called `getStoreSettings()` without in-request `React.cache()`.
   - **Fix:**
     - Wrapped `getStoreSettings`, `getBreeds` ([settings.ts](file:///d:/pawvia/src/lib/supabase/settings.ts)), `getActiveCatalogCounts` ([counts.ts](file:///d:/pawvia/src/lib/supabase/counts.ts)), and `getActiveBanner` ([banners.ts](file:///d:/pawvia/src/lib/supabase/banners.ts)) in `React.cache()`.
     - Executed `getProductBySlug(slug)` (1× live stock RPC), `getCachedApprovedReviews(baseProduct.id)`, optional `loadRatingMap()`, and `loadSignedInContext()` concurrently inside a single `Promise.all(...)`.
     - Parallelized `my_reward_balance` and `pet_profiles` inside `loadSignedInContext()` for signed-in users, while still matching `matchedPet` against **live** reconciled `product.product_variants` after `Promise.all` resolves (zero extra RTTs, 100% live-stock accurate).

4. **`cookies()` / dynamic rendering impact:**
   - Calling `await cookies()` unconditionally keeps `/[locale]/product/[slug]` marked **`ƒ (Dynamic)`** (no Full Route Cache / Edge HTML cache).
   - For anonymous visitors (`!hasAuthCookie`), `cookies()` does **not** trigger any Supabase Auth HTTP call (`getUser()` is skipped when no `sb-*` cookie is present). The dynamic header (`no-store`) is the primary reason live Vercel returns `X-Vercel-Cache: MISS` on every visit.
   - We **intentionally did not** remove live SSR stock reconciliation or refactor auth-cookie reading to client-side fetches in this pass, so anonymous shoppers always receive fresh stock immediately on SSR without layout flash or stale availability.

---

## 3. Caching Strategy Chosen (& Hard Safety Boundaries)

### Why `cacheComponents: true` was NOT enabled
18 existing routes export `export const dynamic = "force-dynamic";` (16 `/admin` routes + `/[locale]/account` + `/[locale]/account/pets`). Under Next.js 16, enabling `cacheComponents: true` breaks builds when routes export `dynamic` / `revalidate` / `fetchCache`. We stayed on the supported `unstable_cache` + `React.cache()` + two-argument `revalidateTag(tag, "max")` pattern.

### What IS cached (public, cookie-less `createPublicServerClient()` only)
| Data | Strategy | Revalidate | Tags |
| :--- | :--- | :---: | :--- |
| Product metadata / relations / media / ratings (`product-by-slug`) | `unstable_cache` + `React.cache()` | `60s` | `catalog-counts` |
| Approved product reviews (`approved-product-reviews`) | `unstable_cache` | `30s` | `catalog-counts` |
| Store settings (`pawvia-store-settings`) | `unstable_cache` + `React.cache()` | `300s` | `store-settings`, `catalog-counts` |
| Breeds directory (`pawvia-breeds-directory`) | `unstable_cache` + `React.cache()` | `300s` | `store-settings` |
| Active catalog counts (`active-catalog-counts`) | `unstable_cache` + `React.cache()` | `60s` | `catalog-counts` |
| Active banners (`active-banner-by-placement`) | `unstable_cache` + `React.cache()` | `60s` | `catalog-counts` |

### Cache invalidation gap fixed (Next.js 16 2-arg `revalidateTag`)
All existing admin product, variant, bulk-import, bulk-photos, bulk-publish, undo, collection, settings, and tips routes already use `revalidateTag(..., "max")` (zero deprecated single-arg calls exist in `src/`). We closed two missing invalidations:
- [src/app/api/admin/reviews/route.ts](file:///d:/pawvia/src/app/api/admin/reviews/route.ts): Added `revalidateTag("catalog-counts", "max")` on `PATCH` and `DELETE` so moderated reviews purge immediately.
- [src/app/api/admin/banners/route.ts](file:///d:/pawvia/src/app/api/admin/banners/route.ts): Added `revalidateTag("catalog-counts", "max")` on `POST`, `PATCH`, and `DELETE` so banner changes purge immediately.

### What is intentionally NOT cached (Safety Boundaries)
- **Live effective variant stock (`stock_qty`):** `reconcileExpiredHoldsOnProducts()` calls `get_effective_variant_stock` RPC **live on every PDP request** (now once instead of twice).
- **Authoritative pricing & checkout totals:** `create_order()` RPC and checkout APIs always recompute totals, discounts, coupons, and stock holds directly in PostgreSQL — never from cached SSR props.
  - *Trade-off note:* Product display `price_kwd` / `sale_price_kwd` rides inside the `60s` `unstable_cache` row (purged immediately via `revalidateTag("catalog-counts", "max")` on admin edits). Checkout never trusts it.
- **Customer-specific / private data:** `cookies()`, `headers()`, auth sessions, `/account`, `/account/pets`, `my_reward_balance`, `pet_profiles`, cart, wishlist, orders, and COD OTP are **never** cached.

---

## 4. Image Delivery Audit (Non-Destructive)

- **LCP image config verified:** [ProductGallery.tsx](file:///d:/pawvia/src/components/product/ProductGallery.tsx) + [CroppedImage.tsx](file:///d:/pawvia/src/components/ui/CroppedImage.tsx) use Next.js 16 `preload={idx === 0}` + `fetchPriority={idx === 0 ? "high" : undefined}` (never combining `preload` with `loading`, zero deprecated `priority`).
- **`sizes` tuning verified:** `"(max-width: 640px) 80vw, (max-width: 1024px) 92vw, 500px"` for multi-slide PDPs with the `72px` desktop rail (`498px` rendered box at `1280px`). Offscreen slides remain lazy; high-res hover-zoom URL loads **only** on first `pointerenter` or focus (never in `<head>`).
- **No demo files overwritten or auto-cropped.** Non-destructive re-encode simulation via `sharp`:

| File (`public/demo/crops/`) | Dimensions | Current Bytes | WebP Q75 (est.) | WebP Q80 (est.) | AVIF Q60 (est.) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `nordic-front.webp` | `506×900` | `133,044 B` | `105,996 B` (`-20.3%`) | `121,256 B` (`-8.9%`) | `78,723 B` (`-40.8%`) |
| `nordic-side.webp` | `380×900` | `70,910 B` | `56,402 B` (`-20.5%`) | `64,256 B` (`-9.4%`) | `44,864 B` (`-36.7%`) |
| `nordic-back.webp` | `443×900` | `105,402 B` | `84,100 B` (`-20.2%`) | `95,868 B` (`-9.0%`) | `65,005 B` (`-38.3%`) |
| `pink-bow-main.webp` | `879×900` | `136,854 B` | `98,812 B` (`-27.8%`) | `119,176 B` (`-12.9%`) | `84,809 B` (`-38.0%`) |
| `plush-hood-main.webp` | `596×900` | `90,444 B` | `65,698 B` (`-27.4%`) | `78,546 B` (`-13.2%`) | `60,618 B` (`-33.0%`) |
| `hero-cat.webp` | `431×720` | `57,506 B` | `43,838 B` (`-23.8%`) | `51,294 B` (`-10.8%`) | `37,789 B` (`-34.3%`) |

- **Recommendations for real production uploads (`>= 1000px`):**
  - Upload square or `4:5` originals at **`1200–1600px` wide** in WebP Q78–82 (`~120–240 KB` typical) so the `1.8×` quality gate (`>= 897px` for the `498px` frame) enables crisp **`2.5×` hover magnifier zoom** without bloating LCP.
  - Keep `next.config.ts` default `qualities: [75]` for normal gallery slides (since hover zoom fetches the raw stored high-res source directly). Optionally evaluate `images: { formats: ["image/avif", "image/webp"] }` on Vercel — expect **~33–41% smaller transfer** on real photos at the trade-off of slightly higher first-request transformation CPU.
  - Note: All current `public/demo/crops/*` files are below `1.8×` of the `498px` desktop frame (`pink-bow-main.webp` is `1.77×`), so the magnifier intentionally suppresses blurry hover zoom and hides the zoom hint while keeping the fullscreen lightbox available.

---

## 5. Security Headers Review (`next.config.ts` — Report Only)

Current headers sent on all routes (confirmed live via `curl -sI`):
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` ✅
- `X-Content-Type-Options: nosniff` ✅
- `Referrer-Policy: strict-origin-when-cross-origin` ✅
- `Permissions-Policy: camera=(), microphone=(), geolocation=(self), payment=(self)` ✅
- `X-Frame-Options: SAMEORIGIN` ✅
- `Content-Security-Policy-Report-Only`: present ✅

### Findings & Recommended `Report-Only` Draft (DO NOT block yet)
1. **No blocking CSP enforced yet** — keep `Content-Security-Policy-Report-Only` until real-traffic violation telemetry is clean (especially Tap/MyFatoorah hosted payment redirects, R3F WebGL shaders, and Vercel Analytics).
2. **Add `Cross-Origin-Opener-Policy: same-origin-allow-popups`** (report/staging test first): protects against cross-origin window leaks without breaking payment gateway redirects or WhatsApp/OAuth popups (`same-origin` could sever gateway/Apple Pay return windows).
3. **Add `Cross-Origin-Resource-Policy: same-site`** cautiously (only on app responses; do not break external OG image scrapers — `/og-brand.png` and `opengraph-image` routes must stay `cross-origin` readable).
4. **Recommended refined `Content-Security-Policy-Report-Only` draft** (add `upgrade-insecure-requests` and explicit `https://wa.me` / `https://api.whatsapp.com` compatibility notes; `unsafe-inline` remains until Next.js nonce middleware is introduced — note nonce middleware forces dynamic rendering on static SSG routes!):

```text
default-src 'self';
script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://va.vercel-scripts.com;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' data: https://fonts.gstatic.com;
img-src 'self' data: blob: https://cimfifkzybzhjkomavmx.supabase.co https://va.vercel-scripts.com;
connect-src 'self' https://cimfifkzybzhjkomavmx.supabase.co wss://cimfifkzybzhjkomavmx.supabase.co https://api.tap.company https://*.tap.company https://api.myfatoorah.com https://apitest.myfatoorah.com https://*.myfatoorah.com https://va.vercel-scripts.com https://vitals.vercel-insights.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io;
worker-src 'self' blob:;
child-src 'self' blob:;
media-src 'self' blob: https://cimfifkzybzhjkomavmx.supabase.co;
frame-src 'self' https://*.tap.company https://*.myfatoorah.com;
object-src 'none';
base-uri 'self';
form-action 'self' https://*.tap.company https://*.myfatoorah.com;
frame-ancestors 'self';
upgrade-insecure-requests
```

- **Compatibility matrix:**
  - **Next.js 16 hydration & inline scripts (`IntroHeadScript`, JSON-LD):** requires `'unsafe-inline'` unless switching to per-request nonces (which disables static SSG/ISR on `/en`, `/ar`, legal pages).
  - **Three.js / R3F / WebGL:** requires `worker-src 'self' blob:` and `blob:` in `img-src`/`connect-src` for Draco/texture loaders; `'unsafe-eval'` can be tested for removal in Report-Only once verified with Drei/Three shader compilation.
  - **Supabase REST / Storage / Auth / Realtime:** covered by `https://*.supabase.co` and `wss://*.supabase.co` (pinned to project host in `next.config.ts`).
  - **WhatsApp links (`https://wa.me/...`):** plain `<a href>` navigations are **not** restricted by `connect-src` or `form-action`.
  - **Payment gateways (Tap / MyFatoorah):** covered by `connect-src`, `frame-src`, and `form-action`.
- **Trusted Types assessment (`require-trusted-types-for 'script'`):** **Do NOT enable yet.** React 19, Framer Motion, Three.js, and Next.js dev/telemetry chunks still touch `innerHTML`/script sinks internally without a default Trusted Types policy. Revisit in `Report-Only` only after removing `'unsafe-eval'` and verifying zero violations across R3F + payment sandboxes.

---

## 6. Before / After Metrics (Local Production Build, Mobile Lighthouse)

| Metric | Baseline | After | Notes |
| :--- | :---: | :---: | :--- |
| Local Cold TTFB (`next start`) | `4,436.6 ms` | **`2,149.5 ms`** | `-51.6%` |
| Local Warm TTFB avg (req #2–#5) | `715.7 ms` | **`362.4 ms`** | `-49.4%` (best `241.2 ms`) |
| Lighthouse Performance Score | `0.51` | **`0.59`** | Single run per state (host CPU variance noted) |
| Lighthouse TTFB (`server-response-time`) | `801 ms` | **`681 ms`** | `-120 ms` |
| Lighthouse FCP | `0.9 s` | **`0.8 s`** | `-0.1 s` |
| Lighthouse LCP | `3.8 s` (`3821 ms`) | **`3.6 s` (`3596 ms`)** | `-225 ms` |
| Lighthouse CLS | `0` | **`0`** | Zero layout shift |
| Lighthouse TBT | `7,030 ms` | `3,630 ms` | Lab TBT fluctuates heavily on this Windows host CPU |
| Lighthouse Speed Index | `7.8 s` | **`3.9 s`** | Improved |
| Total Byte Weight | `1,267 KiB` | `1,264 KiB` | `-3 KiB` |

*(No invented numbers — INP is not measured by synthetic Lighthouse mobile runs.)*

---

## 7. Verification Table

| Check | Result | Details |
| :--- | :---: | :--- |
| `npm run typecheck` | **PASS** | 0 TypeScript errors (`tsc --noEmit`) |
| `npm run lint` | **PASS** | 0 ESLint errors/warnings |
| `npm run test:unit` | **PASS** | 21 test files, **123/123** tests |
| `npm run build` | **PASS** | Next.js `16.5.1` Turbopack, 85/85 static params |
| `e2e/pdp-zoom.spec.ts` | **PASS** | **5/5** (low-res quality gate suppression, `1600×1600` mocked EN/AR flyout & fallback, `1024px` zero overflow, `390px` double-tap zoom + scroll restore, `axe-core` EN/AR lightbox open) |
| `e2e/a11y.spec.ts` | **PASS** | **2/2** (390px & 1280px, 0 serious/critical violations) |
| Cart / Checkout / Gallery E2E | **PASS** | **5/5** (`EN & AR RTL cart`, `Mock payment gateway`, `PDP gallery`, `Breed & Pet Size Finder`, `20-PDP navigation stability`) |

---

## 8. Remaining Issues & Next High-Impact Infra Recommendations
1. **Vercel Region Co-Location (`vercel.json`):** Live `X-Vercel-Id` shows `bom1::iad1` (Mumbai edge → US East function). Configuring `vercel.json` `"regions"` to match the Supabase project region (and closer to Kuwait, e.g. `fra1` or `dxb1` if supported by your plan) will cut the remaining live cross-ocean RTT significantly more than code-only tweaks.
2. **Demo crop resolution:** Existing `public/demo/crops/*` files are `364–879px` wide (`< 1.8×` of the `498px` desktop frame), so hover zoom intentionally stays suppressed until real `>= 1000–1600px` product photos are uploaded.
3. **Optional future Edge caching:** If you later want `X-Vercel-Cache: HIT` on anonymous PDPs, move `isSignedIn` / `rewardBalancePoints` / `matchedPet` out of `page.tsx` into a lightweight client fetch (triggered only when signed in) and keep stock live via `/api/stock` hydration — only do so after verifying no flash of wrong availability.
4. **Pre-existing brittle URL assertion:** `e2e/pawvia.spec.ts:1381` (*Breed & Pet Size Finder*) passed on this run, but previously failed once expecting `/\/en\/shop\?fits=XS&pet=dog/` while receiving `?pet=dog&fits=XS`. Left untouched; recommend normalizing query-param order or updating the regex in a separate QA commit.
5. **Security headers:** Report-Only CSP + `COOP: same-origin-allow-popups` documented above remain un-enforced until violation telemetry is reviewed against live payments and R3F WebGL.

---

## 9. Final Code Review & Release Readiness Audit (Read-Only)

> Conducted on uncommitted working tree of `perf/pdp-ttfb-audit`. Zero application files modified, zero commits/pushes/deploys, zero schema/RLS changes.

### 9.1 File-by-File Code Review Verdict (All 7 Modified Files)

| File | Verdict | Line-by-Line Review Notes |
| :--- | :---: | :--- |
| [src/app/(store)/[locale]/product/[slug]/page.tsx](file:///d:/pawvia/src/app/(store)/[locale]/product/[slug]/page.tsx) | **PASS** *(1 minor note)* | `generateMetadata()` (L39) calls `getProductMetadataBySlug(slug)` (no live stock RPC). `ProductDetailPage()` (L92–97) shares the memoized metadata call, calls `notFound()` **outside** `React.cache()` and `Promise.all()` (L99–101, L192–194), and runs `getProductBySlug(slug)` (1× live stock RPC), `getCachedApprovedReviews(baseProduct.id)`, `loadRatingMap()`, and `loadSignedInContext()` concurrently (L184–190). `fetchBalance()` catches errors (L130–144); `fetchPets()` uses non-throwing Supabase response (L146–159). `matchedPet` matches against **live** reconciled `product.product_variants` (L197–204). *Minor note:* `attachRatingSummaries` returns `null` when a `product_rating_summary` fetch fails transiently, so L176 skips the fallback for that 60s window; review fallback from `reviews` (L216–224) still prevents blank ratings if approved reviews exist. |
| [src/lib/supabase/catalog.ts](file:///d:/pawvia/src/lib/supabase/catalog.ts) | **PASS** | `getProductMetadataBySlug` (L393–402) and `getProductBySlug` (L408–431) both wrap primitive `slug: string` (safe `React.cache()` key identity — no objects/arrays). Both enforce `.eq("is_active", true)` and `filterLaunchProducts(..., showDemo)` via cookie-less `createPublicServerClient()`. Cannot leak drafts, hidden items, or unapproved data. Zero `notFound()`/`redirect()` inside `React.cache()`. `reconcileExpiredHoldsOnProducts()` runs live outside `unstable_cache`. |
| [src/lib/supabase/settings.ts](file:///d:/pawvia/src/lib/supabase/settings.ts) | **PASS** | `getStoreSettings` (L93–95, 0 args) and `getBreeds` (L126–128, primitive `species?: "dog" | "cat"`) use safe `React.cache()` keys around existing `unstable_cache` (`300s`). |
| [src/lib/supabase/counts.ts](file:///d:/pawvia/src/lib/supabase/counts.ts) | **PASS** | `getActiveCatalogCounts` (L80–83, 0 args) wraps persistent `unstable_cache` (`60s`, tag `catalog-counts`) with per-request `React.cache()`. |
| [src/lib/supabase/banners.ts](file:///d:/pawvia/src/lib/supabase/banners.ts) | **PASS** | `getActiveBanner` (L40–42, primitive `placement: BannerPlacement`) wraps persistent `unstable_cache` (`60s`, tag `catalog-counts`) with per-request `React.cache()`. |
| [src/app/api/admin/banners/route.ts](file:///d:/pawvia/src/app/api/admin/banners/route.ts) | **PASS** | Calls valid Next.js 16 two-arg `revalidateTag("catalog-counts", "max")` after `POST` (L61), `PATCH` (L85), and `DELETE` (L103), strictly gated behind `getAuthorizedAdminClient()` and only after confirming `!error`. |
| [src/app/api/admin/reviews/route.ts](file:///d:/pawvia/src/app/api/admin/reviews/route.ts) | **PASS** | Calls valid Next.js 16 two-arg `revalidateTag("catalog-counts", "max")` after `PATCH` (L39) and `DELETE` (L52), strictly gated behind `getAuthorizedAdminClient()` and only after confirming `!error`. |

- **Authoritative checkout safety:** `create_order()`, `/api/orders`, `/api/stock`, and cart/checkout routes were **untouched**. Signed-in `my_reward_balance` and `pet_profiles` are never cached and behave identically to before (with `matchedPet` now strictly live-stock-accurate).

### 9.2 Cache Tag & Invalidation Proof

Direct grep across `src/` for `unstable_cache`, `cacheTag`, `next: { tags`, `revalidateTag`, `updateTag`, and `catalog-counts`:

- **(a) Does `getActiveCatalogCounts()` use a persistent cache or only `React.cache()`?**
  **BOTH:** `src/lib/supabase/counts.ts:71-75` uses persistent `unstable_cache(..., ["active-catalog-counts"], { revalidate: 60, tags: ["catalog-counts"] })`, wrapped inside per-request `React.cache()` at line `80`.
- **(b) Are `banners/route.ts` and `reviews/route.ts` invalidating a matching tag (or no-op)?**
  **MATCHED — NOT a no-op:**
  - `banners.ts:34-38` (`active-banner-by-placement`) has `tags: ["catalog-counts"]` → matches `banners/route.ts:61, 85, 103`.
  - `product/[slug]/page.tsx:17-31` (`approved-product-reviews`) has `tags: ["catalog-counts"]` → matches `reviews/route.ts:39, 52`.
  - `catalog.ts:382-386` (`product-by-slug`, including `rating_summary`) has `tags: ["catalog-counts"]` → matches `reviews/route.ts:39, 52` and all admin product/bulk-import/photo/publish/undo routes.
  - Zero `cacheTag`, zero `use cache`, zero `updateTag`, and zero deprecated single-arg `revalidateTag(tag)` calls exist anywhere in `src/`.
- **(c) Freshness behavior & recommendation:**
  - `revalidateTag("catalog-counts", "max")` uses Next.js 16 stale-while-revalidate semantics: the **first** request after an admin mutation may receive stale cached metadata while background revalidation executes; the **next** request serves fresh data. Live variant `stock_qty` always reflects PostgreSQL immediately via `get_effective_variant_stock`.
  - **Trade-off note:** `"catalog-counts"` is a coarse shared tag across `product-by-slug`, `catalog-products-query`, `approved-product-reviews`, `active-catalog-counts`, `active-banner-by-placement`, `pawvia-store-settings`, `collections`, `collection-counts`, `bundle-spotlight`, and `pet-tips`. Keep these two `revalidateTag` lines as-is (correct & safe); optionally split into granular tags (`banners`, `reviews`, `catalog-products`) in a future cleanup PR to avoid unnecessary cross-invalidation churn.

### 9.3 3-Run Repeatable Lighthouse Mobile & TBT Script Breakdown

3 consecutive runs against the same warmed local production `next start -p 3097` server (idle host, `/en/product/nordic-fair-isle-knit-sweater`):

| Run | Score | TTFB (ms) | FCP (ms) | LCP (ms) | TBT (ms) | CLS | SI (ms) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| #1 | `0.58` | `562` | `787` | `3,585` | `5,384` | `0` | `3,887` |
| #2 | `0.59` | `320` | `780` | `3,568` | `3,655` | `0` | `3,804` |
| #3 | `0.60` | `329` | `790` | `3,584` | `3,398` | `0` | `3,239` |
| **Median (Range)** | **`0.59`** (`0.58–0.60`) | **`329`** (`320–562`) | **`787`** (`780–790`) | **`3,584`** (`3,568–3,585`) | **`3,655`** (`3,398–5,384`) | **`0`** (`0–0`) | **`3,804`** (`3,239–3,887`) |

**Median Run (#2) `mainthread-work-breakdown`:**
- Script Evaluation: `2,844 ms`
- Other: `2,078 ms`
- Style & Layout: `1,334 ms`
- Script Parsing & Compilation: `169 ms`
- Parse HTML & CSS: `73 ms`
- Rendering: `47 ms`
- Garbage Collection: `45 ms`

**Median Run (#2) top `bootup-time` scripts:**
| Script / Source | Total (ms) | Scripting (ms) | Parse/Compile (ms) | Identified Contents |
| :--- | :---: | :---: | :---: | :--- |
| `/_next/static/chunks/3jagh9gy9pg57.js` (`208 KB`) | **`2,721`** | **`2,562`** | `24` | Core **React 19 `react-dom` (`hydrateRoot` / Fiber)** — contains **zero** `three`, R3F, `framer-motion`, `ProductGallery`, or `FullscreenLightbox` |
| `Unattributable` | `1,889` | `15` | `0` | Browser/OS overhead under simulated 4× CPU throttling |
| `/en/product/nordic-fair-isle-knit-sweater` | `1,547` | `44` | `26` | HTML/CSS parse & style/layout |
| `/_next/static/chunks/2kb__jpdyzlkj.js` (`161 KB`) | `188` | `144` | `19` | App/vendor runtime chunk (contains zero `three`, `framer-motion`, `ProductGallery`, or `FullscreenLightbox`) |

**Interpretation:** `93%` of scripted bootup time on local Windows Lighthouse comes from core `react-dom` hydration under simulated CPU throttling on this host — **not** from `three`/R3F, `framer-motion`, or the PDP magnifier/lightbox. This cleanly explains why live PageSpeed Insights mobile reported **`30 ms` TBT** on the same PDP.

### 9.4 Fresh Regression Verification Results

| Check | Result | Exact Details |
| :--- | :---: | :--- |
| `npm run typecheck` | **PASS** | 0 errors |
| `npm run lint` | **PASS** | 0 errors/warnings |
| `npm run test:unit` | **PASS** | 21 test files, **123/123** tests |
| `npm run build` | **PASS** | Next.js `16.5.1` Turbopack, 85/85 static params |
| `e2e/pdp-zoom.spec.ts` | **PASS** | **5/5** (`1600×1600` mocked EN/AR flyout/fallback, low-res suppression, `1024px`, `390px` double-tap, `axe-core` EN/AR) |
| `e2e/a11y.spec.ts` | **PASS** | **2/2** (`390px` & `1280px`, 0 serious/critical violations) |
| Cart / Mock Payment / Gallery / Size Finder / 20-PDP | **PASS** | **5/5** (`1 skipped`: optional COD+Admin test gated on `E2E_ADMIN_EMAIL`) |

- **Total Playwright run:** **12 passed, 1 skipped, 0 failed**.
- *Note on `e2e/pawvia.spec.ts:1381`:* Passed on both runs on this branch, though an earlier run on `feature/pdp-magnifier-zoom` observed query-param order `?pet=dog&fits=XS` vs expected `/\/en\/shop\?fits=XS&pet=dog/`. Untouched; still worth normalizing in a dedicated QA commit if flakiness recurs.

### 9.5 Remaining Risks & Region Recommendation

- **`vercel.json` / `next.config.ts` function region:** Neither file configures a region (`vercel.json` defines only the daily backup cron `0 3 * * *`). Live `X-Vercel-Id: bom1::iad1` confirms Vercel currently executes PDP serverless functions in **`iad1` (US East)** for Mumbai/Middle East traffic.
  - **Recommended separate Dashboard/infra action:** Confirm the Supabase project region in Supabase Dashboard → Project Settings, then configure the matching closest Vercel Function region (`regions` in `vercel.json` or Project Settings → Functions — e.g., `dxb1` / `fra1` if aligned with DB region and plan). Measure live `curl` TTFB before/after deploying that change.
- **Residual trade-offs (non-blocking):**
  - Product display prices remain cached `60s` (`unstable_cache`) with immediate SWR invalidation on admin mutations; `create_order()` remains authoritative.
  - `cookies()` still marks PDP dynamic (`no-store`); moving signed-in hints to a client fetch is an optional future optimization if Edge HTML caching (`X-Vercel-Cache: HIT`) is later desired.
  - Coarse `"catalog-counts"` tag invalidates all tagged storefront caches on banner/review updates (safe, slightly eager).

### 9.6 Final Release Verdict

> **VERDICT: `READY TO COMMIT AS-IS`**
>
> All 7 modified files pass strict TypeScript, ESLint, unit tests (`123/123`), production build, `axe-core` accessibility, and Playwright regression checks (`12 passed, 1 skipped, 0 failed`). Every `React.cache()` wrapper uses primitive/zero arguments, all `revalidateTag(..., "max")` calls match active `unstable_cache` tags using the valid Next.js 16 two-argument signature, live stock reconciliation and authoritative checkout pricing are preserved intact, and local warm TTFB is cut in half (`715.7 ms` → `362.4 ms` avg; `329 ms` 3-run Lighthouse median). No blocking issues remain.

