import { expect, test } from "@playwright/test";

test.describe("Pawvia Storefront & Checkout E2E", () => {
  test("EN & AR RTL cart, no preselected clothing size, WhatsApp prefill, and checkout rendering", async ({
    page,
  }) => {
    // 1. Verify no preselected size on clothing, "Select a size" focus behavior, and no fake ratings/demo copy
    await page.goto("/en/product/nordic-fair-isle-knit-sweater");
    await expect(page.getByRole("heading", { name: /Nordic Fair Isle Knit Sweater/i })).toBeVisible();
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
    await expect(page.getByTestId("whatsapp-float")).toBeVisible();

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

  test("Launch readiness: empty categories/pets hidden, noindex on empty listing, legal pages, and 390px EN/AR screenshots", async ({
    page,
  }) => {
    test.setTimeout(90_000);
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

    // 3. 390px EN & AR screenshots and assertions for Home, Shop, PDP
    await page.setViewportSize({ width: 390, height: 844 });

    const targets = [
      { path: "/en", file: "launch-en-home-390.png" },
      { path: "/ar", file: "launch-ar-home-390.png" },
      { path: "/en/shop", file: "launch-en-shop-390.png" },
      { path: "/ar/shop", file: "launch-ar-shop-390.png" },
      { path: "/en/product/nordic-fair-isle-knit-sweater", file: "launch-en-pdp-390.png" },
      { path: "/ar/product/nordic-fair-isle-knit-sweater", file: "launch-ar-pdp-390.png" },
    ] as const;

    for (const target of targets) {
      await page.goto(target.path, { waitUntil: "networkidle" });
      await expect(page.locator('a[href="#instagram"]')).toHaveCount(0);

      if (target.path === "/en" || target.path === "/ar") {
        await expect(page.locator('a[href$="/pets/birds"]')).toHaveCount(0);
        await expect(page.locator('a[href$="/pets/small-pets"]')).toHaveCount(0);
      }

      if (process.env.E2E_SCREENSHOT_DIR) {
        await page.screenshot({
          path: `${process.env.E2E_SCREENSHOT_DIR}/${target.file}`,
          fullPage: false,
        });
      }
    }
  });

  test("Mock payment gateway success and failure recovery paths", async ({ page }) => {
    await page.goto(
      "/en/checkout/mock?order=PV-20261209-1001&phone=55123456&amount=6.587&method=knet&ref=MOCK-TEST",
    );
    await expect(page.getByText(/6\.587 KWD/i)).toBeVisible();

    if (process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.E2E_SCREENSHOT_DIR}/phase4-mock-gateway.png`,
        fullPage: true,
      });
    }

    await page.getByRole("button", { name: /Simulate Payment Failure/i }).click();
    await expect(page).toHaveURL(/\/en\/checkout\/result.*status=failed/);
    await expect(page.getByRole("button", { name: /Retry Payment/i })).toBeVisible();

    await page.goto(
      "/en/checkout/mock?order=PV-20261209-1001&phone=55123456&amount=6.587&method=knet&ref=MOCK-TEST",
    );
    await page.getByRole("button", { name: /Simulate Payment Success/i }).click();
    await expect(page).toHaveURL(/\/en\/checkout\/result.*status=success/);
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

  test("Security & RLS negative checks: admin routes, REST tables, uploads, and tampered order inputs", async ({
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
    ]) {
      const res = await request.get(endpoint);
      expect(res.status(), endpoint).toBe(401);
    }

    // 2. Middleware protects admin HTML pages
    const adminPageRes = await request.get("/admin/orders", { maxRedirects: 0 });
    expect([302, 303, 307, 308, 401]).toContain(adminPageRes.status());

    // 3. Upload endpoints require authentication
    const adminUploadRes = await request.post("/api/admin/upload");
    expect(adminUploadRes.status()).toBe(401);

    const accountUploadRes = await request.post("/api/account/upload");
    expect(accountUploadRes.status()).toBe(401);

    // 4. create_order & coupon validation reject tampered inputs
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

    // 5. Direct Supabase REST anon checks across restricted tables
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && anonKey) {
      for (const table of [
        "orders",
        "coupons",
        "pet_profiles",
        "referrals",
        "store_credit_ledger",
      ]) {
        const restRes = await request.get(`${supabaseUrl}/rest/v1/${table}?select=id`, {
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        });
        if (restRes.ok()) {
          const rows = (await restRes.json()) as unknown[];
          expect(rows, table).toEqual([]);
        }
      }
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
    test.setTimeout(90_000);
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
      await expect(page.locator("[data-preset]")).toBeVisible();
    }

    // 3. Verify CLS < 0.1 and SEO metadata (hreflang alternates + JSON-LD) on Home, Shop, PDP
    for (const seoPath of ["/en", "/en/shop", "/en/product/nordic-fair-isle-knit-sweater"]) {
      await page.goto(seoPath, { waitUntil: "networkidle" });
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
    const showcaseRegion = page.getByRole("region", {
      name: /Nordic Fair Isle Knit Sweater/i,
    });
    await showcaseRegion.focus();
    await expect(showcaseRegion).toBeFocused();
    const beforeCounter = await showcaseRegion.innerText();
    const beforeMatch = beforeCounter.match(/\((\d+)\/4\)/);
    expect(beforeMatch).not.toBeNull();
    const beforeIdx = Number(beforeMatch![1]);
    const expectedNext = (beforeIdx % 4) + 1;
    await page.keyboard.press("ArrowRight");
    await expect(showcaseRegion).toContainText(`(${expectedNext}/4)`);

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
  });
});
