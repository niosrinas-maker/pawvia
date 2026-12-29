import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const A11Y_ROUTES = [
  { key: "home-en", path: "/en" },
  { key: "home-ar", path: "/ar" },
  { key: "shop-en", path: "/en/shop" },
  { key: "shop-ar", path: "/ar/shop" },
  { key: "pdp-en", path: "/en/product/nordic-fair-isle-knit-sweater" },
  { key: "pdp-ar", path: "/ar/product/nordic-fair-isle-knit-sweater" },
  { key: "cart-en", path: "/en/cart" },
  { key: "cart-ar", path: "/ar/cart" },
  { key: "checkout-en", path: "/en/checkout" },
  { key: "checkout-ar", path: "/ar/checkout" },
  { key: "login-en", path: "/en/account" },
  { key: "login-ar", path: "/ar/account" },
  { key: "admin-login", path: "/admin/login" },
] as const;

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 860 },
] as const;

test.describe("WCAG AA Accessibility Audit (axe-core)", () => {
  for (const vp of VIEWPORTS) {
    test(`no serious/critical axe violations at ${vp.width}px across EN/AR core flows`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await page.setViewportSize(vp);

      // Seed one item in cart so /cart and /checkout render full interactive states (not empty states)
      await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "domcontentloaded" });
      await page.evaluate(() => {
        try {
          window.localStorage.setItem(
            "pawvia-shop-v1",
            JSON.stringify({
              state: {
                cart: [
                  {
                    productId: "11111111-1111-4111-8111-111111111101",
                    variantId: "22222222-2222-4222-8222-222222222201",
                    slug: "nordic-fair-isle-knit-sweater",
                    nameEn: "Nordic Fair Isle Knit Sweater",
                    nameAr: "كنزة شتوية بنقشة نورديك",
                    unitPriceKwd: 3.9,
                    quantity: 1,
                    imageUrl: "/demo/crops/nordic-front.webp",
                    size: "M",
                    colorName: "Black",
                    maxStock: 5,
                    bundleWith: [],
                    bundleDiscountPercent: 15,
                    purchaseType: "one_time",
                    isSubscribable: false,
                    expressEligible: true,
                    rewardPointsOverride: null,
                    dimensionLabel: null,
                  },
                ],
                wishlistIds: [],
                appliedCoupon: null,
                deliveryPreference: "standard",
                cartDrawerOpen: false,
                pdpStickyBarVisible: false,
              },
              version: 1,
            }),
          );
        } catch {
          // ignore
        }
      });

      const findings: Array<{
        route: string;
        id: string;
        impact: string;
        help: string;
        targets: string[];
      }> = [];

      for (const route of A11Y_ROUTES) {
        await page.goto(route.path, { waitUntil: "load", timeout: 45_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(350);

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();

        const severe = results.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );

        for (const v of severe) {
          findings.push({
            route: `${route.key}@${vp.width}`,
            id: v.id,
            impact: v.impact ?? "unknown",
            help: v.help,
            targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")),
          });
        }
      }

      if (findings.length > 0) {
        console.log(`AXE VIOLATIONS (${vp.width}px):\n${JSON.stringify(findings, null, 2)}`);
      }
      expect(findings, `Serious/critical axe violations at ${vp.width}px`).toEqual([]);
    });
  }
});
