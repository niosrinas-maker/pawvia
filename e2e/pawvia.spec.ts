import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

function readEnvFileVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return undefined;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0 && trimmed.slice(0, eq).trim() === name) {
      return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
  return undefined;
}

test.describe("Pawvia Storefront & Checkout E2E", () => {
  test("EN & AR RTL cart, no preselected clothing size, WhatsApp prefill, and checkout rendering", async ({
    page,
  }) => {
    // 1. Verify no preselected size on clothing, Color label displays default color name, and no fake ratings/demo copy
    await page.goto("/en/product/nordic-fair-isle-knit-sweater");
    await expect(page.getByRole("heading", { name: /Nordic Fair Isle Knit Sweater/i })).toBeVisible();
    await expect(page.getByText(/Color:\s*Black/i)).toBeVisible();
    await expect(page.getByText(/Be the first to review/i)).toBeVisible();
    await expect(page.getByText(/Demo Catalog/i)).toHaveCount(0);
    await expect(page.getByText(/Demo item/i)).toHaveCount(0);

    const selectSizeBtn = page.getByRole("button", { name: /Select a size/i });
    await expect(selectSizeBtn).toBeVisible();
    await expect(selectSizeBtn).toHaveAttribute("aria-disabled", "true");
    await selectSizeBtn.click({ force: true });
    await expect(page.getByRole("button", { name: "XS", exact: true })).toBeFocused();

    await page.getByRole("button", { name: "XS", exact: true }).click();
    const addToCartBtn = page.getByRole("button", { name: /Add to Cart/i });
    await expect(addToCartBtn).toHaveAttribute("aria-disabled", "false");
    await addToCartBtn.click();

    // 2. Verify /en/cart shows Nordic sweater and WhatsApp cart link
    await page.goto("/en/cart");
    await expect(page.getByText(/Nordic Fair Isle Knit Sweater/i)).toBeVisible();
    await expect(page.getByText(/3\.900 KWD/i).first()).toBeVisible();

    const waHref = await page
      .getByRole("link", { name: /Order Entire Cart via WhatsApp/i })
      .getAttribute("href");
    expect(waHref).toContain("https://wa.me/");
    expect(decodeURIComponent(waHref ?? "")).toContain("Nordic Fair Isle Knit Sweater");

    // 3. Verify RTL cart & checkout + legal links & zero floating WhatsApp overlap on checkout routes
    const checkoutErrors: string[] = [];
    page.on("pageerror", (err) => checkoutErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") checkoutErrors.push(msg.text());
    });

    await page.goto("/ar/cart");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByTestId("whatsapp-float")).toHaveCount(0);

    await page.goto("/en/checkout");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByRole("heading", { name: /Kuwait Checkout/i })).toBeVisible();
    await expect(page.getByTestId("whatsapp-float")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Terms & Conditions/i }).first()).toBeVisible();

    await page.goto("/ar/checkout");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { name: /إتمام الطلب في الكويت/i })).toBeVisible();
    await expect(page.getByTestId("whatsapp-float")).toHaveCount(0);
    expect(checkoutErrors).toEqual([]);
  });

  test("Launch readiness & mobile conversion: compact header, hero chip, Quick Add size sheet, PDP sticky bar, and 360/390/768 EN/AR screenshots", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    // 1. Legal pages EN & AR render cleanly
    for (const legalRoute of [
      "/en/terms",
      "/en/privacy",
      "/en/returns",
      "/en/shipping",
      "/ar/terms",
      "/ar/privacy",
      "/ar/returns",
      "/ar/shipping",
    ]) {
      const res = await page.goto(legalRoute, { waitUntil: "domcontentloaded" });
      expect(res?.status(), legalRoute).toBe(200);
      await expect(page.locator("article h1")).toBeVisible();
    }

    // 2. Empty pet listing returns noindex
    await page.goto("/en/pets/birds", { waitUntil: "domcontentloaded" });
    const robotsContent = await page.locator('meta[name="robots"]').getAttribute("content");
    expect(robotsContent ?? "").toContain("noindex");

    // 3. Mobile 390px conversion & UX checks (Home, Shop, PDP)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en", { waitUntil: "networkidle" });

    // Chrome height above H1 <= 112px; global announcement bar hides on home while InfoMarquee is shown
    const header = page.getByTestId("store-header");
    await expect(page.getByTestId("announcement-bar")).toHaveCount(0);
    await expect(page.getByTestId("info-marquee")).toBeVisible();
    const headerBox = await header.boundingBox();
    expect(headerBox?.height ?? 0).toBeLessThanOrEqual(112);

    // Search icon expands cleanly to a field on mobile
    await page.getByTestId("mobile-search-toggle").click();
    await expect(page.getByRole("searchbox", { name: /Search products/i })).toBeFocused();
    await page.keyboard.press("Escape");

    // Real product chip reflects featured product title & price dynamically and links to PDP; no Motion Tilt on non-iOS
    const heroChip = page.getByTestId("hero-product-chip");
    await expect(heroChip).toContainText(/Nordic Fair Isle/i);
    await expect(heroChip).toContainText(/3\.900 KWD/i);
    await expect(page.getByText(/Paw Charm/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Enable Motion Tilt/i })).toHaveCount(0);

    // TrustBar 2x2 grid compact on mobile
    const trustBox = await page.getByTestId("trust-bar").boundingBox();
    expect(trustBox?.height ?? 999).toBeLessThan(220);

    // ProductCard Quick Add opens size sheet with size required (not preselected)
    await page.goto("/en/shop", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Quick Add/i }).first().click();
    const sheetBtn = page.getByRole("dialog").getByRole("button", { name: /Select a size/i });
    await expect(sheetBtn).toBeDisabled();
    await page.getByRole("dialog").getByRole("button", { name: "M", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: /Add to Cart/i })).toBeEnabled();
    await page.keyboard.press("Escape");

    // PDP trust summary directly under Add to Cart, Complete the Look (when partner active), and sticky mobile bar on scroll
    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });
    await expect(page.getByTestId("pdp-trust-summary")).toBeVisible();
    if ((await page.getByText(/Complete the Look/i).count()) > 0) {
      await expect(page.getByRole("button", { name: /Add both/i })).toBeVisible();
    }
    await expect(page.getByTestId("whatsapp-float")).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.65));
    await expect(page.getByTestId("pdp-sticky-bar")).toBeVisible();
    await expect(page.getByTestId("pdp-sticky-whatsapp")).toBeVisible();
    await expect(page.getByTestId("whatsapp-float")).toHaveCount(0);

    // 4. 360 / 390 / 768 EN & AR screenshots across Home, Shop, and PDP
    const widths = [360, 390, 768] as const;
    const targets = [
      { key: "home", en: "/en", ar: "/ar" },
      { key: "shop", en: "/en/shop", ar: "/ar/shop" },
      {
        key: "pdp",
        en: "/en/product/nordic-fair-isle-knit-sweater",
        ar: "/ar/product/nordic-fair-isle-knit-sweater",
      },
    ] as const;

    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      for (const target of targets) {
        for (const loc of ["en", "ar"] as const) {
          const url = target[loc];
          await page.goto(url, { waitUntil: "load" });
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator('a[href="#instagram"]')).toHaveCount(0);

          if (target.key === "home") {
            await expect(page.locator('a[href$="/pets/birds"]')).toHaveCount(0);
            await expect(page.locator('a[href$="/pets/small-pets"]')).toHaveCount(0);
          }

          if (process.env.E2E_SCREENSHOT_DIR) {
            await page.screenshot({
              path: `${process.env.E2E_SCREENSHOT_DIR}/mobile-${loc}-${target.key}-${width}.png`,
              fullPage: false,
            });
          }
        }
      }
    }
  });

  test("Mock payment gateway & return page status polling (never trusts URL status)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // Visiting return page with forged ?status=success must NEVER trust URL param without API confirmation
    await page.goto("/en/checkout/result?order=PV-FORGED-0001&token=bad&status=success");
    await expect(page.getByRole("heading", { name: /Payment Not Completed/i })).toBeVisible({
      timeout: 20_000,
    });

    await page.goto(
      "/en/checkout/mock?order=PV-20261209-1001&token=TOK123&amount=6.587&method=knet&ref=MOCK-TEST",
    );
    await expect(page.getByText(/6\.587 KWD/i)).toBeVisible();

    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/phase4-mock-gateway.png`,
        fullPage: true,
      });
    }

    await page.getByRole("button", { name: /Simulate Payment Failure/i }).click();
    await expect(page).toHaveURL(/\/en\/checkout\/result\?order=PV-20261209-1001/, {
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: /Retry Payment/i })).toBeVisible({
      timeout: 20_000,
    });

    await page.goto(
      "/en/checkout/mock?order=PV-20261209-1001&token=TOK123&amount=6.587&method=knet&ref=MOCK-TEST",
    );
    await page.getByRole("button", { name: /Simulate Payment Success/i }).click();
    await expect(page).toHaveURL(/\/en\/checkout\/result\?order=PV-20261209-1001/, {
      timeout: 15_000,
    });
    await expect(page.getByRole("heading", { name: /Payment Confirmed!/i })).toBeVisible({
      timeout: 20_000,
    });
  });

  test("Care Corner & VIP pages render cleanly in EN and AR", async ({ page }) => {
    await page.goto("/en/care-corner");
    await expect(page.getByText(/Kuwait Winter Knitwear Guide/i)).toBeVisible();
    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/phase4-care-corner.png`,
        fullPage: true,
      });
    }
    await page.goto("/en/care-corner/how-to-measure-your-pet");
    await expect(page.getByRole("link", { name: /Smart Size Calculator/i })).toBeVisible();
    await page.goto("/en/vip");
    await expect(page.locator("code", { hasText: "PAWVIAVIP" }).first()).toBeVisible();
  });

  test("Security & RLS negative checks: admin routes, REST tables, storage buckets, webhook & headers", async ({
    page,
    request,
  }) => {
    // 1. Unauthenticated admin endpoints must return 401
    for (const endpoint of [
      "/api/admin/orders",
      "/api/admin/products",
      "/api/admin/customers",
      "/api/admin/coupons",
      "/api/admin/reviews",
      "/api/admin/care",
      "/api/admin/banners",
      "/api/admin/orders/release-expired",
    ]) {
      const res = await request.get(endpoint);
      expect([401, 405], endpoint).toContain(res.status());
    }

    // 2. Proxy middleware protects admin HTML pages & redirects unauthenticated visitors to /admin/login
    for (const adminPath of ["/admin", "/admin/orders", "/admin/products", "/admin/coupons"]) {
      const adminPageRes = await request.get(adminPath, { maxRedirects: 0 });
      expect([302, 303, 307, 308], adminPath).toContain(adminPageRes.status());
      expect(adminPageRes.headers()["location"] ?? "").toContain("/admin/login");
    }

    await page.goto("/admin/products");
    await expect(page).toHaveURL(/\/admin\/login/);

    // 3. Upload & webhook endpoints fail closed for unauthenticated/unsigned calls
    const adminUploadRes = await request.post("/api/admin/upload");
    expect(adminUploadRes.status()).toBe(401);

    const accountUploadRes = await request.post("/api/account/upload");
    expect(accountUploadRes.status()).toBe(401);

    const webhookRes = await request.post("/api/payments/webhook", {
      data: { orderNumber: "PV-FAKE", gatewayRef: "REF", outcome: "paid" },
    });
    expect([401, 503]).toContain(webhookRes.status());

    // Cron route returns 401 when missing/invalid Authorization Bearer CRON_SECRET
    const cronNoAuthRes = await request.get("/api/cron/release-expired-holds");
    expect(cronNoAuthRes.status()).toBe(401);
    const cronBadAuthRes = await request.get("/api/cron/release-expired-holds", {
      headers: { Authorization: "Bearer invalid-cron-token" },
    });
    expect(cronBadAuthRes.status()).toBe(401);

    // 4. Security headers + Content-Security-Policy-Report-Only present on responses
    const homeHeadersRes = await request.get("/en");
    const h = homeHeadersRes.headers();
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("geolocation=(self)");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["content-security-policy-report-only"]).toContain("frame-ancestors 'self'");

    // 5. create_order & coupon validation reject tampered inputs
    const negativeQtyOrder = await request.post("/api/orders", {
      data: {
        items: [{ variant_id: "00000000-0000-4000-8000-000000000001", qty: -2 }],
        customer_name: "Test Buyer",
        phone: "55123456",
        governorate: "hawalli",
        area: "Salmiya",
        block: "4",
        street: "10",
        house_building: "12",
        delivery_type: "standard",
        payment_method: "cod",
        credit_used_kwd: 0,
      },
    });
    expect(negativeQtyOrder.status()).toBe(400);

    const negativeCreditOrder = await request.post("/api/orders", {
      data: {
        items: [{ variant_id: "00000000-0000-4000-8000-000000000001", qty: 1 }],
        customer_name: "Test Buyer",
        phone: "55123456",
        governorate: "hawalli",
        area: "Salmiya",
        block: "4",
        street: "10",
        house_building: "12",
        delivery_type: "standard",
        payment_method: "cod",
        credit_used_kwd: -5,
      },
    });
    expect(negativeCreditOrder.status()).toBe(400);

    const badCouponRes = await request.post("/api/coupons/validate", {
      data: { code: "EXPIRED_OR_INVALID_CODE", subtotal: 10 },
    });
    expect(badCouponRes.status()).toBe(200);
    const badCouponJson = (await badCouponRes.json()) as { valid?: boolean };
    expect(badCouponJson.valid).toBe(false);

    // 6. Direct Supabase REST anon checks across restricted tables & both storage buckets
    const supabaseUrl = readEnvFileVar("NEXT_PUBLIC_SUPABASE_URL");
    const anonKey = readEnvFileVar("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    if (supabaseUrl && anonKey) {
      for (const table of [
        "orders",
        "coupons",
        "pet_profiles",
        "referrals",
        "store_credit_ledger",
        "payment_events",
      ]) {
        const restRes = await request.get(`${supabaseUrl}/rest/v1/${table}?select=id`, {
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        });
        if (restRes.ok()) {
          const rows = (await restRes.json()) as unknown[];
          expect(rows, table).toEqual([]);
        }
      }

      const uploadImgRes = await request.post(
        `${supabaseUrl}/storage/v1/object/product-images/products/rls-probe/test.png`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            "Content-Type": "image/png",
          },
          data: Buffer.from("89504e470d0a1a0a", "hex"),
        },
      );
      expect([400, 401, 403], "product-images anon upload blocked").toContain(
        uploadImgRes.status(),
      );

      const uploadModelRes = await request.post(
        `${supabaseUrl}/storage/v1/object/models-3d/rls-probe/test.glb`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            "Content-Type": "model/gltf-binary",
          },
          data: Buffer.from("glTF"),
        },
      );
      expect([400, 401, 403], "models-3d anon upload blocked").toContain(
        uploadModelRes.status(),
      );
    }
  });

  test("Responsive & RTL layout matrix across 360, 390, 768, 1024 and 1440 px widths", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const widths = [360, 390, 768, 1024, 1440] as const;
    const routes = [
      { path: "/en", dir: "ltr" },
      { path: "/ar", dir: "rtl" },
      { path: "/en/shop", dir: "ltr" },
      { path: "/en/product/nordic-fair-isle-knit-sweater", dir: "ltr" },
      { path: "/ar/checkout", dir: "rtl" },
      { path: "/admin/login", dir: "ltr" },
    ] as const;

    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of routes) {
        await page.goto(route.path, { waitUntil: "domcontentloaded" });
        await expect(page.locator("html")).toHaveAttribute("dir", route.dir);

        const overflowInfo = await page.evaluate(() => {
          const diff = document.documentElement.scrollWidth - window.innerWidth;
          if (diff <= 1) return { diff, offenders: [] };
          const offenders = Array.from(document.querySelectorAll("*"))
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
            })
            .slice(0, 6)
            .map((el) => `${el.tagName}.${el.className.toString().slice(0, 60)} (${Math.round(el.getBoundingClientRect().left)}..${Math.round(el.getBoundingClientRect().right)})`);
          return { diff, offenders };
        });
        expect(
          overflowInfo.diff,
          `Horizontal overflow at ${width}px on ${route.path}: ${overflowInfo.offenders.join(" | ")}`,
        ).toBeLessThanOrEqual(1);

        // Verify mobile header touch targets are >= 44px on narrow viewports
        if (width <= 390 && route.path === "/en") {
          const menuBox = await page
            .getByRole("button", { name: /Open navigation menu/i })
            .boundingBox();
          expect(menuBox?.width ?? 0).toBeGreaterThanOrEqual(44);
          expect(menuBox?.height ?? 0).toBeGreaterThanOrEqual(44);
        }

        if (process.env.E2E_SCREENSHOT_DIR) {
          if (width === 1440 && route.path === "/en") {
            await page.screenshot({
              path: `${process.env.E2E_SCREENSHOT_DIR}/phase5-en-home-1440.png`,
              fullPage: false,
            });
          } else if (width === 360 && route.path === "/ar") {
            await page.screenshot({
              path: `${process.env.E2E_SCREENSHOT_DIR}/phase5-ar-home-360.png`,
              fullPage: false,
            });
          } else if (
            width === 1440 &&
            route.path === "/en/product/nordic-fair-isle-knit-sweater"
          ) {
            await page.screenshot({
              path: `${process.env.E2E_SCREENSHOT_DIR}/phase5-en-pdp-1440.png`,
              fullPage: false,
            });
          } else if (width === 390 && route.path === "/admin/login") {
            await page.screenshot({
              path: `${process.env.E2E_SCREENSHOT_DIR}/phase5-admin-login-390.png`,
              fullPage: false,
            });
          }
        }
      }
    }
  });

  test("3D tiers, static fallback, frame timing, and 20-navigation disposal stability", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Static tier / low-end fallback
    await page.goto("/en?tier=static", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("[data-render-tier='static']").first()).toBeVisible();

    // Measure requestAnimationFrame frame time sample on Hero & verify click stability + context loss fallback
    await page.goto("/en", { waitUntil: "networkidle" });
    const heroStage = page.getByRole("region", { name: /Interactive 3D showcase/i });
    await expect(heroStage).toBeVisible();
    await heroStage.click();
    await heroStage.click();

    const hadCanvas = (await heroStage.locator("canvas").count()) > 0;
    if (hadCanvas) {
      await heroStage.locator("canvas").first().evaluate((canvas) => {
        canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      });
      await expect(heroStage).toHaveAttribute("data-render-tier", "static");
      await expect(heroStage.locator("canvas")).toHaveCount(0);
    }

    const frameStats = await page.evaluate(async () => {
      return await new Promise<{ frames: number; avgMs: number }>((resolve) => {
        const times: number[] = [];
        let last = performance.now();
        function step(now: number) {
          times.push(now - last);
          last = now;
          if (times.length >= 20) {
            const avg = times.reduce((a, b) => a + b, 0) / times.length;
            resolve({ frames: times.length, avgMs: Math.round(avg * 100) / 100 });
          } else {
            requestAnimationFrame(step);
          }
        }
        requestAnimationFrame(step);
      });
    });
    expect(frameStats.frames).toBe(20);
    expect(frameStats.avgMs).toBeLessThan(100);

    // 2. Navigate across visible 3D presets 20 times to confirm clean unmount/disposal with zero errors
    const pdpPaths = [
      "/en/product/nordic-fair-isle-knit-sweater",
      "/en/product/pink-cable-knit-pearl-bow-sweater",
      "/en/product/teddy-plush-hooded-harness-coat",
    ];
    for (let i = 0; i < 20; i++) {
      await page.goto(pdpPaths[i % pdpPaths.length]!, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("pdp-gallery")).toBeVisible();
    }

    // 3. Verify CLS < 0.1 and SEO metadata (hreflang alternates + JSON-LD) on Home, Shop, PDP
    for (const seoPath of ["/en", "/en/shop", "/en/product/nordic-fair-isle-knit-sweater"]) {
      await page.goto(seoPath, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('meta[name="description"]', { state: "attached" });
      const metrics = await page.evaluate(async () => {
        const clsEntries = performance.getEntriesByType("layout-shift") as unknown as Array<{
          value: number;
          hadRecentInput: boolean;
        }>;
        const cls = clsEntries
          .filter((e) => !e.hadRecentInput)
          .reduce((sum, e) => sum + e.value, 0);
        const title = document.title;
        const hasDesc = Boolean(document.querySelector('meta[name="description"]')?.getAttribute("content"));
        const hasHreflangEn = Boolean(document.querySelector('link[rel="alternate"][hreflang="en"]'));
        const hasHreflangAr = Boolean(document.querySelector('link[rel="alternate"][hreflang="ar"]'));
        return { cls, title, hasDesc, hasHreflangEn, hasHreflangAr };
      });
      expect(metrics.cls, `CLS on ${seoPath}`).toBeLessThan(0.1);
      expect(metrics.title.length, `Title on ${seoPath}`).toBeGreaterThan(3);
      expect(metrics.hasDesc, `Description on ${seoPath}`).toBe(true);
      expect(metrics.hasHreflangEn, `hreflang=en on ${seoPath}`).toBe(true);
      expect(metrics.hasHreflangAr, `hreflang=ar on ${seoPath}`).toBe(true);
    }

    expect(consoleErrors).toEqual([]);
  });

  test("Keyboard accessibility walkthrough on storefront & 3D turntable viewer", async ({
    page,
  }) => {
    await page.goto("/en");
    await page.keyboard.press("Tab");
    const focusedHref = await page.evaluate(() => {
      return (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href") ?? "";
    });
    expect(focusedHref).toBe("#main-content");

    await page.goto("/en/product/nordic-fair-isle-knit-sweater");
    const galleryRegion = page.getByRole("region", {
      name: /Nordic Fair Isle Knit Sweater/i,
    });
    await galleryRegion.focus();
    await expect(galleryRegion).toBeFocused();
    const galleryDots = page.getByTestId("pdp-gallery").locator('button[aria-current]');
    const beforeLabel = await page
      .getByTestId("pdp-gallery")
      .locator('button[aria-current="true"]')
      .first()
      .getAttribute("aria-label");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () =>
        page
          .getByTestId("pdp-gallery")
          .locator('button[aria-current="true"]')
          .first()
          .getAttribute("aria-label"),
      )
      .not.toBe(beforeLabel);
    expect(await galleryDots.count()).toBeGreaterThanOrEqual(1);

    // Ensure product & hero images carry descriptive alt attributes
    const emptyAltCount = await page.evaluate(() => {
      return Array.from(document.querySelectorAll("img")).filter(
        (img) => img.getAttribute("alt") === null || img.getAttribute("alt")?.trim() === "",
      ).length;
    });
    expect(emptyAltCount).toBe(0);
  });

  test("Reduced motion hydration on /en and /ar hero produces zero console or page errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.emulateMedia({ reducedMotion: "reduce" });

    for (const path of ["/en", "/ar", "/en/product/nordic-fair-isle-knit-sweater"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.locator("h1")).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test("Arabic copy, Kuwait trust content, payment gating, and RTL QA at 390px and 1280px", async ({
    page,
  }) => {
    test.setTimeout(150_000);

    // 1. Live payment claim is gated when no live gateway is configured
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("trust-bar")).toContainText(
      /Cash on Delivery & WhatsApp Ordering/i,
    );
    await expect(page.getByText(/KNET & Apple Pay Ready/i)).toHaveCount(0);

    // 2. Bilingual About/Contact & Shipping pages show Kuwait hours, cutoff, and 6 governorates
    for (const loc of ["en", "ar"] as const) {
      await page.goto(`/${loc}/about`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("delivery-promise-full")).toBeVisible();
      await expect(page.getByTestId("delivery-promise-full").locator("tbody tr")).toHaveCount(6);
      await page.goto(`/${loc}/shipping`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("delivery-promise-full")).toBeVisible();
    }

    // 3. Seed an item into cart for Cart Drawer & Checkout RTL inspection
    await page.goto("/ar/product/nordic-fair-isle-knit-sweater", { waitUntil: "load" });
    await expect(page.getByTestId("price-display").first()).toHaveAttribute("dir", "ltr");
    await expect(page.getByTestId("price-display").first()).toContainText("3.900 د.ك");
    await page.getByRole("button", { name: "XS", exact: true }).click();
    await page.getByRole("button", { name: /أضف إلى السلة/i }).click();

    // 4. Full RTL QA across 390px and 1280px for home, shop, PDP, cart drawer, checkout, account
    for (const width of [390, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });

      const rtlRoutes = [
        { key: "home", path: "/ar" },
        { key: "shop", path: "/ar/shop" },
        { key: "pdp", path: "/ar/product/nordic-fair-isle-knit-sweater" },
        { key: "checkout", path: "/ar/checkout" },
        { key: "account", path: "/ar/account" },
      ] as const;

      for (const route of rtlRoutes) {
        await page.goto(route.path, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);

        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        await expect(page.locator("html")).toHaveAttribute("lang", "ar");

        // No horizontal scroll
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `RTL overflow at ${width}px on ${route.path}`).toBeLessThanOrEqual(1);

        // Directional icons with rtl:rotate-180 actually mirror (CSS `rotate: 180deg` or `transform`)
        const unmirroredCount = await page.evaluate(() => {
          return Array.from(document.querySelectorAll("svg.rtl\\:rotate-180"))
            .filter((el) => {
              const s = getComputedStyle(el);
              const hasRotate = Boolean(s.rotate && s.rotate !== "none" && s.rotate !== "0deg");
              const hasTransform = Boolean(s.transform && s.transform !== "none");
              return !hasRotate && !hasTransform;
            })
            .length;
        });
        expect(unmirroredCount, `Unmirrored rtl:rotate-180 SVGs on ${route.path}`).toBe(0);

        if (route.key === "pdp") {
          // Breadcrumb separator icons mirrored + KWD price LTR in RTL
          await expect(page.getByTestId("pdp-breadcrumb").locator("svg").first()).toHaveClass(
            /rtl:rotate-180/,
          );
          await expect(page.getByTestId("price-display").first()).toHaveAttribute("dir", "ltr");
          await expect(page.getByTestId("price-display").first()).toContainText("3.900 د.ك");
          await expect(page.getByTestId("delivery-promise-compact")).toBeVisible();

          // Check gallery tab switching (when interactive tab is present) and carousel chevron mirroring via stable testids
          const interactiveTab = page.getByTestId("gallery-tab-interactive");
          if ((await interactiveTab.count()) > 0 && (await interactiveTab.isVisible())) {
            await interactiveTab.click();
            await page.getByTestId("gallery-tab-gallery").click();
          }
          await expect(page.getByTestId("pdp-gallery")).toBeVisible();
          const prevArrow = page.getByTestId("gallery-prev");
          const nextArrow = page.getByTestId("gallery-next");
          if ((await prevArrow.count()) > 0 && (await nextArrow.count()) > 0) {
            await expect(prevArrow.locator("svg")).toHaveClass(/rtl:rotate-180/);
            await expect(nextArrow.locator("svg")).toHaveClass(/rtl:rotate-180/);
          }
        }

        if (route.key === "checkout") {
          // Phone (+965) and total price render dir="ltr" inside RTL
          await expect(page.locator("#chk-phone").locator("..")).toHaveAttribute("dir", "ltr");
          await expect(page.locator('aside [dir="ltr"]').first()).toBeVisible();
        }

        if (process.env.E2E_SCREENSHOT_DIR) {
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/rtl-ar-${route.key}-${width}.png`,
            fullPage: false,
          });
        }
      }

      // Cart Drawer RTL check (side="end" -> physical left edge & negative slide offset in RTL)
      await page.goto("/ar/shop", { waitUntil: "load" });
      await page.getByRole("button", { name: /سلة التسوق/i }).click();
      const cartDialog = page.getByRole("dialog", { name: /سلة التسوق/i });
      await expect(cartDialog).toBeVisible();
      const cartDrawerPanel = cartDialog.locator("[data-side='end']");
      await expect(cartDrawerPanel).toHaveAttribute("data-slide-offset", "-320");
      await page.waitForTimeout(350);
      const cartBox = await cartDrawerPanel.boundingBox();
      expect(cartBox?.x ?? 999).toBeLessThanOrEqual(2);
      await expect(cartDialog.getByTestId("delivery-promise-compact")).toBeVisible();

      if (process.env.E2E_SCREENSHOT_DIR) {
        await page.screenshot({
          path: `${process.env.E2E_SCREENSHOT_DIR}/rtl-ar-cart-drawer-${width}.png`,
          fullPage: false,
        });
      }
      await page.keyboard.press("Escape");

      // Mobile Navigation Drawer RTL check at 390px (side="start" -> physical right edge & positive slide offset)
      if (width === 390) {
        await page.getByRole("button", { name: /فتح قائمة التنقل/i }).click();
        const navDialog = page.getByRole("dialog", { name: /بافيا|باوفيا/i });
        await expect(navDialog).toBeVisible();
        const navDrawerPanel = navDialog.locator("[data-side='start']");
        await expect(navDrawerPanel).toHaveAttribute("data-slide-offset", "320");
        await page.waitForTimeout(350);
        const navBox = await navDrawerPanel.boundingBox();
        expect(Math.abs((navBox?.x ?? 0) + (navBox?.width ?? 0) - width)).toBeLessThanOrEqual(2);
        await page.keyboard.press("Escape");
      }
    }
  });

  test("E-Commerce SEO, OpenGraph images, JSON-LD, sitemap/robots, hyphenated category redirects, and accessibility", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const seoRoutes = [
      { url: "/en", expectIndex: true, expectOgType: "website" },
      { url: "/ar", expectIndex: true, expectOgType: "website" },
      { url: "/en/shop", expectIndex: true, expectOgType: "website" },
      { url: "/en/shop?sort=price_asc", expectIndex: false, canonicalEndsWith: "/en/shop", expectOgType: "website" },
      { url: "/en/shop/clothing", expectIndex: true, expectOgType: "website" },
      { url: "/en/pets/dogs", expectIndex: true, expectOgType: "website" },
      { url: "/en/pets/birds", expectIndex: false, expectTitleNotRaw: "birds | Pawvia", expectOgType: "website" },
      { url: "/en/product/nordic-fair-isle-knit-sweater", expectIndex: true, expectOgType: "website" },
      { url: "/en/care-corner", expectIndex: true, expectOgType: "website" },
      { url: "/en/returns", expectIndex: true, expectOgType: "website" },
      { url: "/en/cart", expectIndex: false, expectOgType: "website" },
      { url: "/en/checkout", expectIndex: false, expectOgType: "website" },
      { url: "/en/account", expectIndex: false, expectOgType: "website" },
    ];

    const seenDescriptions = new Map<string, string>();

    for (const r of seoRoutes) {
      await page.goto(r.url, { waitUntil: "domcontentloaded" });
      const title = await page.title();
      expect(title.trim().length, `Missing <title> on ${r.url}`).toBeGreaterThan(3);
      if (r.expectTitleNotRaw) {
        expect(title).not.toBe(r.expectTitleNotRaw);
      }

      const description =
        (await page.locator('meta[name="description"]').getAttribute("content")) ?? "";
      expect(description.length, `Missing meta description on ${r.url}`).toBeGreaterThan(10);
      expect(description.length, `Meta description > 155 chars on ${r.url}: ${description}`).toBeLessThanOrEqual(155);

      const baseRoute = r.url.split("?")[0]!;
      const prevOwner = seenDescriptions.get(description);
      if (!r.url.includes("?") && prevOwner && prevOwner !== baseRoute) {
        throw new Error(`Duplicate meta description shared between ${prevOwner} and ${r.url}`);
      }
      if (!r.url.includes("?")) {
        seenDescriptions.set(description, baseRoute);
      }

      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canonical, `Missing canonical on ${r.url}`).toBeTruthy();
      if (r.canonicalEndsWith) {
        expect(canonical?.endsWith(r.canonicalEndsWith)).toBe(true);
      }

      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveCount(1);
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
      const xDefaultHref = await page
        .locator('link[rel="alternate"][hreflang="x-default"]')
        .getAttribute("href");
      expect(xDefaultHref).toContain("/en");

      for (const prop of ["og:title", "og:description", "og:url", "og:type", "og:site_name", "og:locale", "og:image"]) {
        const val = await page.locator(`meta[property="${prop}"]`).getAttribute("content");
        expect(val, `Missing ${prop} on ${r.url}`).toBeTruthy();
      }
      expect(await page.locator('meta[property="og:type"]').getAttribute("content")).toBe(r.expectOgType);
      const ogLocale = await page.locator('meta[property="og:locale"]').getAttribute("content");
      expect(ogLocale).toBe(r.url.startsWith("/ar") ? "ar_AR" : "en_US");
      expect(await page.locator('meta[name="twitter:card"]').getAttribute("content")).toBe(
        "summary_large_image",
      );
      const ogImgUrl = await page.locator('meta[property="og:image"]').getAttribute("content");
      const twImgUrl = await page.locator('meta[name="twitter:image"]').getAttribute("content");
      expect(ogImgUrl).toBeTruthy();
      expect(twImgUrl).toBeTruthy();

      const ogImgRes = await request.get(ogImgUrl!);
      expect(ogImgRes.status(), `Failed OG image ${ogImgUrl} from ${r.url}`).toBe(200);
      expect(ogImgRes.headers()["content-type"]).toContain("image/");

      const robotsValues = await page
        .locator('meta[name="robots"]')
        .evaluateAll((els) => els.map((el) => el.getAttribute("content") ?? ""));
      if (!r.expectIndex) {
        expect(
          robotsValues.some((v) => v.includes("noindex")),
          `Expected noindex on ${r.url} (got ${JSON.stringify(robotsValues)})`,
        ).toBe(true);
      } else {
        expect(robotsValues.some((v) => v.includes("noindex"))).toBe(false);
      }
    }

    // Underscore legacy category redirects (permanent 308 -> hyphenated)
    const redirectRes = await request.get("/en/shop/collars_leashes", { maxRedirects: 0 });
    expect([301, 308]).toContain(redirectRes.status());
    expect(redirectRes.headers()["location"]).toContain("/en/shop/collars-leashes");

    // robots.txt & sitemap.xml
    const robotsTxt = await (await request.get("/robots.txt")).text();
    for (const dis of ["/admin", "/api", "/cart", "/checkout", "/account"]) {
      expect(robotsTxt).toContain(dis);
    }
    const sitemapXml = await (await request.get("/sitemap.xml")).text();
    expect(sitemapXml).toContain("<lastmod>");
    expect(sitemapXml).toContain('hreflang="en"');
    expect(sitemapXml).toContain('hreflang="ar"');
    expect(sitemapXml).not.toContain("collars_leashes");

    // JSON-LD on Home, Category, and PDP
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    const homeLd = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const homeTypes = homeLd.map((raw) => (JSON.parse(raw) as { "@type": string })["@type"]);
    expect(homeTypes).toContain("Organization");
    expect(homeTypes).toContain("WebSite");

    // Logo accessibility label & swatch accessibility labels
    await expect(page.locator('header a[href="/en"]')).toHaveAttribute("aria-label", "Pawvia");

    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "domcontentloaded" });
    const pdpLd = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const pdpParsed = pdpLd.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    const breadcrumb = pdpParsed.find((d) => d["@type"] === "BreadcrumbList");
    const productSchema = pdpParsed.find((d) => d["@type"] === "Product");
    expect(breadcrumb).toBeTruthy();
    expect(productSchema).toBeTruthy();
    const offer = productSchema?.offers as Record<string, unknown>;
    expect(offer.priceCurrency).toBe("KWD");
    expect(offer.price).toBe("3.900");
    // Truthful SEO: omit priceValidUntil when no real sale end date exists
    expect(offer.priceValidUntil).toBeUndefined();
    expect(offer.shippingDetails).toBeTruthy();
    const returnPolicy = offer.hasMerchantReturnPolicy as Record<string, unknown>;
    expect(returnPolicy).toBeTruthy();
    expect(returnPolicy.merchantReturnDays).toBe(7);
    expect(returnPolicy.refundType).toBe("https://schema.org/ExchangeRefund");
  });

  test("Optional full COD checkout + Admin status flow (runs when E2E_ADMIN_EMAIL is set)", async ({
    page,
  }) => {
    const adminEmail = process.env.E2E_ADMIN_EMAIL;
    const adminPassword = process.env.E2E_ADMIN_PASSWORD;
    test.skip(!adminEmail || !adminPassword, "Set E2E_ADMIN_EMAIL & E2E_ADMIN_PASSWORD after applying migrations 0001-0005.");

    await page.goto("/en/product/nordic-fair-isle-knit-sweater");
    await page.getByRole("button", { name: "XS", exact: true }).click();
    await page.getByRole("button", { name: /Add to Cart/i }).click();
    await page.goto("/en/cart");
    await page.getByPlaceholder(/PAWVIAVIP/i).fill("PAWVIAVIP");
    await page.getByRole("button", { name: /^Apply$/i }).click();
    await expect(page.getByText(/PAWVIAVIP active/i)).toBeVisible();

    await page.goto("/en/checkout");
    await page.fill("#chk-name", "Playwright Test");
    await page.fill("#chk-phone", "55123456");
    await page.fill("#chk-block", "4");
    await page.fill("#chk-street", "10");
    await page.fill("#chk-house", "12");
    await page.getByLabel(/Cash on Delivery/i).check();
    await page.getByLabel(/I agree to Pawvia/i).check();
    await page.getByRole("button", { name: /Confirm & Place Order/i }).click();
    await expect(page).toHaveURL(/\/en\/orders\/PV-/);

    // Admin login & order visibility
    await page.goto("/admin/login");
    await page.fill("#admin-email", adminEmail!);
    await page.fill("#admin-password", adminPassword!);
    await page.getByRole("button", { name: /Sign In to Admin/i }).click();
    await page.goto("/admin/orders");
    await expect(page.getByText(/Playwright Test/i).first()).toBeVisible();

    // Smoke-check /admin/products/new & /admin/products/[id] SSR render without intl errors
    const newProdRes = await page.goto("/admin/products/new");
    expect(newProdRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: /Create Product/i })).toBeVisible();
    await expect(page.getByText(/Live Storefront Preview/i)).toBeVisible();

    const editProdRes = await page.goto("/admin/products/11111111-1111-4111-8111-111111111109");
    if (editProdRes && editProdRes.status() !== 404) {
      expect(editProdRes.status()).toBe(200);
      await expect(page.getByRole("button", { name: /Save Product/i })).toBeVisible();
      await expect(page.getByText(/Live Storefront Preview/i)).toBeVisible();
    }
  });

  test("V2 Prompt A (A1 Intro, A2 InfoMarquee, A3 PortalZoom): EN/AR responsive 360/390/768/1280, CLS=0, reduced-motion, no-JS & 4x CPU", async ({
    browser,
    page,
  }) => {
    test.setTimeout(120_000);

    // 1. Fresh context on /en: intro plays once, Hero H1 already visible in DOM, Skip works & never replays
    const freshCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const freshPage = await freshCtx.newPage();
    await freshPage.addInitScript(() => {
      type LayoutShiftEntry = PerformanceEntry & { value?: number; hadRecentInput?: boolean };
      (window as Window & { __clsSum?: number }).__clsSum = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as LayoutShiftEntry[]) {
          if (!entry.hadRecentInput) {
            (window as Window & { __clsSum?: number }).__clsSum =
              ((window as Window & { __clsSum?: number }).__clsSum ?? 0) + (entry.value ?? 0);
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await freshPage.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(freshPage.getByRole("heading", { level: 1 })).toBeAttached();
    const introAttr = await freshPage.locator("html").getAttribute("data-intro");
    expect(["play", "done"]).toContain(introAttr);

    // Wait for intro to finish cleanly (or click Skip if visible)
    await expect(freshPage.locator("html")).toHaveAttribute("data-intro", "done", {
      timeout: 5000,
    });
    await expect(freshPage.locator("#pawvia-intro-curtain")).toHaveCount(0);

    // Same-session reload/navigation must skip intro immediately
    await freshPage.goto("/en/shop", { waitUntil: "domcontentloaded" });
    await expect(freshPage.getByTestId("announcement-bar")).toBeVisible();
    await freshPage.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(freshPage.locator("html")).toHaveAttribute("data-intro", "skip");

    const cls = await freshPage.evaluate(
      () => (window as Window & { __clsSum?: number }).__clsSum ?? 0,
    );
    expect(cls).toBeLessThanOrEqual(0.01);

    // 2. Skip button + /ar RTL intro in another fresh context
    const arCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const arPage = await arCtx.newPage();
    await arPage.goto("/ar", { waitUntil: "domcontentloaded" });
    const skipBtn = arPage.getByTestId("intro-skip-button");
    if (await skipBtn.isVisible().catch(() => false)) {
      await expect(skipBtn).toHaveText(/تخطي/);
      const box = await skipBtn.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await skipBtn.click();
    }
    await expect(arPage.locator("html")).toHaveAttribute("data-intro", "done", { timeout: 5000 });
    await arCtx.close();

    // 3. Deep link never plays intro
    const deepCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const deepPage = await deepCtx.newPage();
    await deepPage.goto("/en/product/nordic-fair-isle-knit-sweater", {
      waitUntil: "domcontentloaded",
    });
    await expect(deepPage.locator("html")).toHaveAttribute("data-intro", "skip");
    await deepCtx.close();

    // 4. Reduced motion & JS-disabled contexts never show intro overlay & render final portal state
    const rmCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(rmPage.locator("html")).toHaveAttribute("data-intro", "skip");
    await expect(rmPage.getByTestId("portal-zoom-section")).toHaveAttribute(
      "data-portal-mode",
      "static",
    );
    await rmCtx.close();

    const noJsCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    });
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(noJsPage.locator("#pawvia-intro-curtain")).toBeHidden();
    await expect(noJsPage.getByRole("heading", { level: 1 })).toBeVisible();
    await noJsCtx.close();

    // 5. A2 InfoMarquee + A3 PortalZoom + Quick Add size enforcement & 4x CPU scroll frame-timing check
    const cdp = await freshCtx.newCDPSession(freshPage);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    await expect(freshPage.getByTestId("announcement-bar")).toHaveCount(0);
    const marquee = freshPage.getByTestId("info-marquee");
    await expect(marquee).toBeVisible();
    await expect(marquee.getByText(/Pawvia Rewards/i)).toHaveCount(0);
    const marqueeBoxMobile = await marquee.boundingBox();
    expect(marqueeBoxMobile?.height ?? 0).toBeLessThanOrEqual(48);

    const portalSection = freshPage.getByTestId("portal-zoom-section");
    await portalSection.scrollIntoViewIfNeeded();
    await freshPage.waitForTimeout(350);

    // Scroll through portal and measure average animation frame delta under 4x CPU throttling
    const avgFrameMs = await freshPage.evaluate(async () => {
      return await new Promise<number>((resolve) => {
        const samples: number[] = [];
        let last = performance.now();
        let count = 0;
        const step = () => {
          const now = performance.now();
          samples.push(now - last);
          last = now;
          window.scrollBy({ top: 60, behavior: "instant" });
          count += 1;
          if (count < 10) {
            requestAnimationFrame(step);
          } else {
            const avg = samples.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, samples.length - 1);
            resolve(avg);
          }
        };
        requestAnimationFrame(step);
      });
    });
    console.log(`PORTAL_4X_CPU_AVG_FRAME_MS=${avgFrameMs.toFixed(2)}`);
    expect(avgFrameMs).toBeLessThan(65);

    await expect(freshPage.getByTestId("portal-zoom-cta")).toBeVisible();
    await expect(freshPage.getByTestId("portal-rail-card").first()).toBeVisible();

    // Test Quick Add inside Portal Rail enforces clothing size selection
    await freshPage
      .getByTestId("portal-rail-card")
      .first()
      .getByRole("button", { name: /Quick Add/i })
      .click();
    const modalSelectSize = freshPage.getByRole("dialog").getByRole("button", { name: /Select a size/i });
    await expect(modalSelectSize).toBeDisabled();
    await freshPage.getByRole("dialog").getByRole("button", { name: "M", exact: true }).click();
    await freshPage.getByRole("dialog").getByRole("button", { name: /Add to Cart/i }).click();
    await expect(freshPage.getByRole("heading", { name: /Your Shopping Bag/i })).toBeVisible();

    await freshCtx.close();

    // 6. Responsive screenshots at 360, 390, 768, 1280 in EN and AR
    for (const width of [360, 390, 768, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });
      for (const loc of ["en", "ar"] as const) {
        await page.goto(`/${loc}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `Horizontal overflow on /${loc} at ${width}px`).toBeLessThanOrEqual(1);
        if (process.env.E2E_SCREENSHOT_DIR) {
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2-home-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
          await page.getByTestId("portal-zoom-section").evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const targetTop = window.scrollY + rect.top + rect.height * 0.48;
            window.scrollTo({ top: targetTop, behavior: "instant" });
          });
          await page.waitForTimeout(300);
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2-portal-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
        }
      }
    }
  });

  test("V2 Prompt B: CategoryBento, collections/[slug], hover/touch ProductCard, PetTipsSlider, keyboard walkthrough & screenshots", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);

    // 1. Verify desktop Home order & CategoryBento hides empty collections
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/en", { waitUntil: "networkidle" });

    await expect(page.getByTestId("category-bento")).toBeVisible();
    await expect(page.getByTestId("bento-tile-dogs")).toBeVisible();
    await expect(page.getByTestId("bento-tile-cats")).toBeVisible();
    await expect(page.getByTestId("bento-tile-winter-knitwear")).toBeVisible();
    await expect(page.getByTestId("bento-tile-collars-leashes")).toHaveCount(0);
    await expect(page.getByTestId("bento-tile-orthopedic-beds")).toHaveCount(0);
    await expect(page.getByTestId("bento-tile-interactive-toys")).toHaveCount(0);

    const sectionOrder = await page.evaluate(() => {
      const selectors = [
        '[data-testid="info-marquee"]',
        '[data-testid="trust-bar"]',
        '[data-testid="portal-zoom-section"]',
        '[data-testid="category-bento"]',
        '[data-testid="pet-tips-slider"]',
      ];
      return selectors.map((sel) => {
        const el = document.querySelector(sel);
        return el ? el.getBoundingClientRect().top + window.scrollY : -1;
      });
    });
    expect(sectionOrder.every((y) => y > 0)).toBe(true);
    for (let i = 1; i < sectionOrder.length; i += 1) {
      expect(sectionOrder[i]!).toBeGreaterThan(sectionOrder[i - 1]!);
    }

    // 2. Navigate to /collections/winter-knitwear & /shop compact bento
    await page.getByTestId("bento-tile-winter-knitwear").click();
    await expect(page).toHaveURL(/\/en\/collections\/winter-knitwear/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1, name: /Winter Knitwear/i })).toBeVisible();
    await expect(page.getByTestId("product-card-nordic-fair-isle-knit-sweater")).toBeVisible();

    await page.goto("/en/shop", { waitUntil: "networkidle" });
    await expect(page.getByTestId("category-bento-compact")).toBeVisible();

    // 3. Hover-reveal ProductCard: lazy decode on hover, zero layout shift, key-spec badge, desktop popover VariantPicker
    const nordicCard = page.getByTestId("product-card-nordic-fair-isle-knit-sweater");
    const boxBeforeHover = await nordicCard.boundingBox();
    expect(boxBeforeHover).not.toBeNull();

    // Before hovering, secondary lifestyle hero-cat should NOT have been mounted inside the card
    const secondaryLayerBefore = await nordicCard.locator('img[alt*="worn by pet"]').count();
    expect(secondaryLayerBefore).toBe(0);

    await nordicCard.hover();
    await page.waitForTimeout(350);
    const boxAfterHover = await nordicCard.boundingBox();
    expect(boxAfterHover?.height).toBe(boxBeforeHover?.height);
    await expect(nordicCard.getByText(/Warm acrylic knit/i)).toBeVisible();

    await page.getByTestId("quick-add-nordic-fair-isle-knit-sweater").click();
    const desktopPopover = page.getByTestId("quick-add-popover-nordic-fair-isle-knit-sweater");
    await expect(desktopPopover).toBeVisible();
    await expect(desktopPopover.getByText(/SKU:/i)).toBeVisible();
    await expect(desktopPopover.getByText(/Color:\s*Black/i)).toBeVisible();
    await expect(desktopPopover.getByRole("button", { name: /Select a size/i })).toBeDisabled();
    await desktopPopover.getByRole("button", { name: "M", exact: true }).click();
    await desktopPopover.getByRole("button", { name: /Add to Cart/i }).click();
    await expect(desktopPopover).toHaveCount(0);

    // Keyboard Escape walkthrough
    await nordicCard.focus();
    await page.getByTestId("quick-add-nordic-fair-isle-knit-sweater").focus();
    await page.keyboard.press("Enter");
    await expect(desktopPopover).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(desktopPopover).toHaveCount(0);

    // 4. Touch device ProductCard: 44px media toggle pill & mobile BottomSheet
    const touchCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const touchPage = await touchCtx.newPage();
    await touchPage.goto("/en/shop", { waitUntil: "networkidle" });
    const touchToggle = touchPage.getByTestId("media-toggle-nordic-fair-isle-knit-sweater");
    await expect(touchToggle).toBeVisible();
    const toggleBox = await touchToggle.boundingBox();
    expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await touchToggle.tap();
    await expect(touchToggle).toHaveAttribute("aria-pressed", "true");

    await touchPage.getByTestId("quick-add-nordic-fair-isle-knit-sweater").tap();
    await expect(touchPage.getByTestId("quick-add-sheet-nordic-fair-isle-knit-sweater")).toBeVisible();
    await touchCtx.close();

    // 5. PetTipsSlider dots via IntersectionObserver & responsive EN/AR screenshots (360, 390, 768, 1280)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en", { waitUntil: "networkidle" });
    const tipsSlider = page.getByTestId("pet-tips-slider");
    await tipsSlider.scrollIntoViewIfNeeded();
    await expect(tipsSlider).toBeVisible();
    await tipsSlider.getByRole("button", { name: /Next tip/i }).click();
    await page.waitForTimeout(450);
    await expect(tipsSlider.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");

    // Measure CLS on 390px home
    const clsScore = await page.evaluate(async () => {
      return await new Promise<number>((resolve) => {
        let total = 0;
        const po = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
            if (!shift.hadRecentInput) total += shift.value ?? 0;
          }
        });
        try {
          po.observe({ type: "layout-shift", buffered: true });
        } catch {
          resolve(0);
          return;
        }
        setTimeout(() => {
          po.disconnect();
          resolve(total);
        }, 300);
      });
    });
    expect(clsScore).toBeLessThan(0.05);

    for (const width of [360, 390, 768, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });
      for (const loc of ["en", "ar"] as const) {
        await page.goto(`/${loc}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `Overflow on /${loc} at ${width}px`).toBeLessThanOrEqual(1);

        if (process.env.E2E_SCREENSHOT_DIR) {
          await page.getByTestId("category-bento").scrollIntoViewIfNeeded();
          await page.waitForTimeout(250);
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2b-bento-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
          await page.getByTestId("pet-tips-slider").scrollIntoViewIfNeeded();
          await page.waitForTimeout(250);
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2b-tips-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
        }
      }
    }
  });
});

test.describe("V2 Prompt C: PDP Gallery, Variants, Size Finder & 20-PDP Stability", () => {
  test("PDP gallery, fullscreen lightbox focus return, share modal, variant switch & URL sync", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });

    // Gallery renders and arrow advances slide
    await expect(page.getByTestId("pdp-gallery")).toBeVisible();
    const nextBtn = page.getByTestId("gallery-next");
    if (await nextBtn.isVisible()) {
      await nextBtn.click();
      await page.waitForTimeout(250);
    }

    // Share modal fallback opens
    await page.getByTestId("pdp-share-button").click();
    await expect(page.getByTestId("pdp-share-modal")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pdp-share-modal")).toHaveCount(0);

    // Fullscreen lightbox opens as <dialog> and Esc restores focus to fullscreen button
    const fsBtn = page.getByTestId("pdp-fullscreen-button");
    await fsBtn.click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(fsBtn).toBeFocused();

    // Variant switch: disabled pre-size -> XS -> M updates SKU, stock badge & URL
    const addBtn = page.getByTestId("pdp-add-to-cart");
    await expect(addBtn).toContainText(/Select a size/i);

    await page.getByTestId("variant-pill-XS").click();
    await expect(page).toHaveURL(/size=XS/);
    await expect(page.getByText(/PWV-NORDIC-001-XS/)).toBeVisible();

    await page.getByTestId("variant-pill-M").click();
    await expect(page).toHaveURL(/size=M/);
    await expect(page.getByText(/PWV-NORDIC-001-M/)).toBeVisible();
    await expect(page.getByText(/Only 2 left/i)).toBeVisible();
    await expect(addBtn).toContainText(/Add to Cart/i);

    // Add to Cart and verify Checkout express fallback banner clears invalid preference safely
    await addBtn.click();
    await page.evaluate(() => {
      try {
        const raw = localStorage.getItem("pawvia-shop-v1");
        if (raw) {
          const parsed = JSON.parse(raw) as { state?: Record<string, unknown> };
          if (parsed.state) parsed.state.deliveryPreference = "express";
          localStorage.setItem("pawvia-shop-v1", JSON.stringify(parsed));
        }
      } catch {
        // ignore
      }
    });
    await page.goto("/en/checkout", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Breed & Pet Size Finder on /size-guide, Hero link, /shop?fits= & PDP drawer", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Hero links to /size-guide
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/en", { waitUntil: "networkidle" });
    const heroFinderLink = page.getByRole("link", { name: /Find my pet's size/i });
    await expect(heroFinderLink).toBeVisible();
    await heroFinderLink.click();
    await expect(page).toHaveURL(/\/en\/size-guide/, { timeout: 15_000 });

    // Breed selection + weight override
    await expect(page.getByTestId("pet-size-finder")).toBeVisible();
    await page.getByTestId("breed-select").selectOption("french-bulldog");
    await expect(page.getByTestId("size-finder-result")).toBeVisible();
    await page.getByLabel(/Weight \(kg\)/i).fill("2");
    await expect(page.getByTestId("size-finder-result")).toContainText(/XS/);

    // Show matching items -> /shop?fits=XS&pet=dog
    await page.getByRole("link", { name: /Show matching items/i }).click();
    await expect(page).toHaveURL(/\/en\/shop\?fits=XS&pet=dog/, { timeout: 15_000 });
    await expect(page.getByTestId("shop-size-finder-strip")).toBeVisible();

    // PDP Find my size drawer preselects recommended size M
    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });
    await page.getByTestId("pdp-find-size-btn").click();
    await expect(page.getByTestId("pet-size-finder")).toBeVisible();
    await page.getByLabel(/Chest Girth \(cm\)/i).fill("42");
    await expect(page.getByTestId("size-finder-result")).toContainText(/M/);
    await page.getByRole("button", { name: /Select size M/i }).click();
    await expect(page.getByTestId("variant-pill-M")).toHaveAttribute("aria-pressed", "true");

    expect(errors).toEqual([]);
  });

  test("20-PDP navigation WebGL/canvas stability & responsive EN/AR PDP + Size Guide screenshots", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    const slugs = [
      "nordic-fair-isle-knit-sweater",
      "pink-cable-knit-pearl-bow-sweater",
      "teddy-plush-hooded-harness-coat",
    ];
    for (let i = 0; i < 20; i++) {
      const slug = slugs[i % slugs.length]!;
      await page.goto(`/en/product/${slug}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }

    // Check EN & AR across 360, 390, 768, 1280 for PDP + Size Guide
    for (const width of [360, 390, 768, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });
      for (const loc of ["en", "ar"] as const) {
        await page.goto(`/${loc}/product/nordic-fair-isle-knit-sweater`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForTimeout(300);
        const pdpOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(pdpOverflow, `Overflow on /${loc} PDP at ${width}px`).toBeLessThanOrEqual(1);

        if (process.env.E2E_SCREENSHOT_DIR) {
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2c-pdp-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
        }

        await page.goto(`/${loc}/size-guide`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(250);
        const sgOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(sgOverflow, `Overflow on /${loc}/size-guide at ${width}px`).toBeLessThanOrEqual(1);

        if (process.env.E2E_SCREENSHOT_DIR && (width === 390 || width === 1280)) {
          await page.screenshot({
            path: `${process.env.E2E_SCREENSHOT_DIR}/v2c-sizeguide-${loc}-${width}.png`,
            fullPage: false,
            caret: "initial",
          });
        }
      }
    }

    expect(errors).toEqual([]);
  });
});

test.describe("V2 Prompt D: Admin Security Boundary & Full EN/AR Storefront Journey", () => {
  test("unauthenticated new admin pages redirect to login & new /api/admin endpoints return 401", async ({
    request,
    page,
  }) => {
    for (const endpoint of [
      "/api/admin/settings",
      "/api/admin/collections",
      "/api/admin/tips",
      "/api/admin/subscriptions",
    ]) {
      const res = await request.get(endpoint);
      expect(res.status(), endpoint).toBe(401);
    }

    for (const adminPath of [
      "/admin/settings",
      "/admin/collections",
      "/admin/tips",
      "/admin/subscriptions",
      "/admin/products/photos",
      "/admin/products/imports",
    ]) {
      const res = await request.get(adminPath, { maxRedirects: 0 });
      expect([302, 303, 307, 308], adminPath).toContain(res.status());
      expect(res.headers()["location"] ?? "").toContain("/admin/login");
    }

    const exportRes = await request.get("/api/admin/products/export");
    expect(exportRes.status()).toBe(401);

    for (const postEndpoint of [
      "/api/admin/products/bulk-import",
      "/api/admin/products/bulk-photos",
      "/api/admin/products/bulk-publish",
      "/api/admin/products/imports/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/undo",
    ]) {
      const res = await request.post(postEndpoint, { data: {} });
      expect(res.status(), postEndpoint).toBe(401);
    }

    await page.goto("/admin/settings");
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("full v2 storefront journey in EN and AR across 360/390/768/1280 with zero overflow or errors", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    // EN Desktop Journey: Home (Intro/Marquee/Portal/Bento) -> Size Finder -> Shop -> PDP -> Cart -> Checkout
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/en", { waitUntil: "networkidle" });
    await expect(page.getByTestId("info-marquee")).toBeVisible();
    await expect(page.getByTestId("category-bento")).toBeVisible();

    await page.getByRole("link", { name: /Find my pet's size/i }).click();
    await expect(page).toHaveURL(/\/en\/size-guide/, { timeout: 15_000 });
    await page.getByTestId("breed-select").selectOption("pomeranian");
    await expect(page.getByTestId("size-finder-result")).toBeVisible();

    await page.getByRole("link", { name: /Show matching items/i }).click();
    await expect(page).toHaveURL(/\/en\/shop\?fits=/, { timeout: 15_000 });

    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });
    await page.getByTestId("variant-pill-M").click();
    await page.getByTestId("pdp-add-to-cart").click();

    await page.goto("/en/cart", { waitUntil: "networkidle" });
    await expect(page.getByText(/3\.900 KWD/).first()).toBeVisible();
    await page.goto("/en/checkout", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // AR RTL responsive check across 360, 390, 768, 1280
    for (const width of [360, 390, 768, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ["/ar", "/ar/shop", "/ar/product/nordic-fair-isle-knit-sweater", "/ar/cart"]) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(250);
        const dir = await page.locator("html").getAttribute("dir");
        expect(dir).toBe("rtl");
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `Overflow on ${route} at ${width}px`).toBeLessThanOrEqual(1);
      }
    }

    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/v2d-pdp-en-1280.png`,
        fullPage: false,
      });
      await page.goto("/ar/cart", { waitUntil: "networkidle" });
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/v2d-cart-ar-1280.png`,
        fullPage: false,
      });
    }

    expect(errors).toEqual([]);
  });

  test("Admin Bulk Import API fails closed (401) & admin browser flow for Paste JSON Auto-Fill and 3-product CSV drafts", async ({
    request,
    page,
  }) => {
    const anonRes = await request.post("/api/admin/products/bulk-import", {
      data: { csvText: "slug,name_en,name_ar,category,pet_types,price_kwd" },
    });
    expect(anonRes.status()).toBe(401);

    const adminEmail = process.env.E2E_ADMIN_EMAIL;
    const adminPassword = process.env.E2E_ADMIN_PASSWORD;
    test.skip(!adminEmail || !adminPassword, "Set E2E_ADMIN_EMAIL & E2E_ADMIN_PASSWORD for live admin UI verification.");

    await page.goto("/admin/login");
    await page.fill("#admin-email", adminEmail!);
    await page.fill("#admin-password", adminPassword!);
    await page.getByRole("button", { name: /Sign In to Admin/i }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // 1. Paste JSON Auto-Fill on /admin/products/new preserves image & active state
    await page.goto("/admin/products/new");
    await page.getByTestId("open-paste-json-btn").click();
    await page.getByTestId("paste-json-textarea").fill(
      JSON.stringify({
        name_en: "E2E JSON Coat",
        name_ar: "معطف اختبار",
        category: "clothing",
        pet_type: "dog",
        price_kwd: "6,250 KWD",
        variants: [{ size: "M", color_name_en: "Cream", color_hex: "#FAF6F0", stock_qty: 4 }],
      }),
    );
    await page.getByTestId("apply-json-autofill").click();
    await expect(page.locator("#prod-name-en")).toHaveValue("E2E JSON Coat");
    await expect(page.locator("#prod-price")).toHaveValue("6.250");

    // 2. Bulk CSV Import of 3 drafts shows Draft · needs photos badges & stays absent from storefront
    await page.goto("/admin/products");
    await page.getByTestId("open-bulk-csv-btn").click();
    const runTag = Date.now();
    const csvThree =
      "slug,name_en,name_ar,category,pet_types,price_kwd,variant_size,color_name_en,color_hex,stock_qty\n" +
      `e2e-csv-1-${runTag},E2E Draft One ${runTag},مسودة ١,clothing,dog,4.000,S,Black,#1B1B1B,5\n` +
      `e2e-csv-2-${runTag},E2E Draft Two ${runTag},مسودة ٢,clothing,dog,4.000,M,Black,#1B1B1B,5\n` +
      `e2e-csv-3-${runTag},E2E Draft Three ${runTag},مسودة ٣,clothing,dog,4.000,L,Black,#1B1B1B,5\n`;
    await page.getByTestId("bulk-csv-file-input").setInputFiles({
      name: "three-drafts.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvThree, "utf8"),
    });
    await page.getByTestId("submit-bulk-csv").click();
    await expect(page.getByTestId("products-filter-drafts")).toBeVisible();
    await page.getByTestId("products-filter-drafts").click();
    await expect(page.getByText(`E2E Draft One ${runTag}`)).toBeVisible();

    await page.goto(`/en/product/e2e-csv-1-${runTag}`);
    await expect(page.getByRole("heading", { name: new RegExp(`E2E Draft One ${runTag}`) })).toHaveCount(0);
  });

  test("Admin Bulk Photo Import: drop 4 files for 2 drafts, match, upload, and publish one", async ({
    page,
  }) => {
    const adminEmail = process.env.E2E_ADMIN_EMAIL;
    const adminPassword = process.env.E2E_ADMIN_PASSWORD;
    test.skip(!adminEmail || !adminPassword, "Set E2E_ADMIN_EMAIL & E2E_ADMIN_PASSWORD for live admin photo E2E.");

    await page.goto("/admin/login");
    await page.fill("#admin-email", adminEmail!);
    await page.fill("#admin-password", adminPassword!);
    await page.getByRole("button", { name: /Sign In to Admin/i }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // Seed 2 drafts via Bulk CSV Import (draft 1 publish-ready after photo; draft 2 missing description_ar)
    await page.goto("/admin/products");
    await page.getByTestId("open-bulk-csv-btn").click();
    const runTag = Date.now();
    const slug1 = `e2e-photo-1-${runTag}`;
    const slug2 = `e2e-photo-2-${runTag}`;
    const csvTwo =
      "slug,name_en,name_ar,category,pet_types,price_kwd,description_ar,variant_size,color_name_en,color_hex,stock_qty\n" +
      `${slug1},E2E Photo Knit ${runTag},كنزة اختبار,clothing,dog,4.500,وصف عربي جاهز للنشر,S,Black,#1B1B1B,5\n` +
      `${slug2},E2E Photo Draft ${runTag},مسودة بدون وصف,clothing,cat,3.500,,M,Cream,#FAF6F0,4\n`;
    await page.getByTestId("bulk-csv-file-input").setInputFiles({
      name: "two-photo-drafts.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvTwo, "utf8"),
    });
    await page.getByTestId("submit-bulk-csv").click();
    await expect(page.getByTestId("products-filter-drafts")).toBeVisible();

    await page.goto("/admin/products/photos");
    // Minimal 1x1 PNG buffer
    const tinyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+fX0AAAAASUVORK5CYII=",
      "base64",
    );

    await page.getByTestId("bulk-photo-files-input").setInputFiles([
      { name: `${slug1}__main.png`, mimeType: "image/png", buffer: tinyPng },
      { name: `${slug1}__front.png`, mimeType: "image/png", buffer: tinyPng },
      { name: `${slug2}__main.png`, mimeType: "image/png", buffer: tinyPng },
      { name: `${slug2}__lifestyle-1.png`, mimeType: "image/png", buffer: tinyPng },
    ]);

    await expect(page.getByTestId(`photo-matrix-row-${slug1}`)).toBeVisible();
    await expect(page.getByTestId(`photo-matrix-row-${slug2}`)).toBeVisible();

    await page.getByTestId("upload-all-photos-btn").click();
    await expect(page.getByText(/Saved/i).first()).toBeVisible({ timeout: 30_000 });

    // Select both and publish -> only slug1 publishes, slug2 stays draft with reason
    await page.getByTestId(`select-product-${slug2}`).check();
    await page.getByTestId("publish-selected-btn").click();
    await expect(page.getByTestId("publish-ineligible-report")).toContainText("Arabic description");
    await expect(page.getByTestId(`photo-matrix-row-${slug1}`)).toContainText("Active");
  });

  test("Admin Bulk Export -> Edit Price/Stock -> Update Diff & Undo -> SKU Photo Matching", async ({
    page,
  }) => {
    const adminEmail = process.env.E2E_ADMIN_EMAIL;
    const adminPassword = process.env.E2E_ADMIN_PASSWORD;
    test.skip(!adminEmail || !adminPassword, "Set E2E_ADMIN_EMAIL & E2E_ADMIN_PASSWORD for live export/update/undo E2E.");

    await page.goto("/admin/login");
    await page.fill("#admin-email", adminEmail!);
    await page.fill("#admin-password", adminPassword!);
    await page.getByRole("button", { name: /Sign In to Admin/i }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // 1. Export Catalog -> verify CSV download & edit stock/price on Nordic sweater
    await page.goto("/admin/products");
    const exportRes = await page.request.get("/api/admin/products/export");
    expect(exportRes.status()).toBe(200);
    const exportedCsv = await exportRes.text();
    expect(exportedCsv).toContain("nordic-fair-isle-knit-sweater");

    // 2. Import edited price/stock in Update mode, review diff table, confirm & verify
    const updateCsv =
      "slug,sku,price_kwd,stock_qty\n" +
      "nordic-fair-isle-knit-sweater,,4.800,2\n";
    await page.getByTestId("open-bulk-csv-btn").click();
    await page.getByTestId("import-mode-update_prices_stock").check();
    await page.getByTestId("bulk-csv-file-input").setInputFiles({
      name: "price-stock-update.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(updateCsv, "utf8"),
    });
    await expect(page.getByTestId("bulk-csv-diff-table")).toBeVisible();
    await page.getByTestId("submit-bulk-csv").click();

    // 3. Visit Import History & click Undo on latest batch
    await page.goto("/admin/products/imports");
    await expect(page.getByTestId("import-batches-list")).toBeVisible();
    const firstUndoBtn = page.locator('[data-testid^="undo-batch-"]').first();
    await firstUndoBtn.click();
    await expect(page.getByTestId("undo-result-banner")).toBeVisible();

    // 4. Verify SKU-named photos match automatically on /admin/products/photos
    await page.goto("/admin/products/photos");
    const tinyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+fX0AAAAASUVORK5CYII=",
      "base64",
    );
    await page.getByTestId("bulk-photo-files-input").setInputFiles([
      { name: "nordic-fair-isle-knit-sweater-studio.png", mimeType: "image/png", buffer: tinyPng },
      { name: "nordic-fair-isle-knit-sweater-lifestyle.png", mimeType: "image/png", buffer: tinyPng },
    ]);
    await expect(page.getByTestId("photo-matrix-row-nordic-fair-isle-knit-sweater")).toContainText("main");
  });
});
