import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Generates a crisp 1600x1600 high-resolution PNG buffer in the browser context
// so we can verify the >= 1.8x hover zoom path even when demo fixtures are smaller.
async function makeHighResPngBase64(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 1600;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#FAF6F0";
    ctx.fillRect(0, 0, 1600, 1600);
    ctx.fillStyle = "#3B2318";
    ctx.fillRect(200, 200, 1200, 1200);
    ctx.fillStyle = "#D89AA5";
    ctx.beginPath();
    ctx.arc(800, 800, 420, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FAF6F0";
    ctx.lineWidth = 12;
    for (let i = 0; i < 1600; i += 80) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 1600);
      ctx.stroke();
    }
    return c.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(b64, "base64");
}

test.describe("PDP Magnifier Zoom & Fullscreen Lightbox", () => {
  test("Quality gate suppresses blurry zoom & hides hint on low-res demo image, lightbox still works", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });

    const slide = page.locator('[data-testid="pdp-gallery"] [data-slide-index="0"]');
    const box = await slide.boundingBox();
    expect(box).not.toBeNull();
    // Hovering triggers lazy high-res check -> nordic-front.webp is 506px < 1.8 * ~498px
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.waitForTimeout(400);

    await expect(page.locator(".pdp-zoom-wrapper")).toHaveAttribute("data-zooming", "false");
    await expect(page.getByTestId("pdp-zoom-hint")).toHaveCount(0);

    // Lightbox remains available via explicit button
    await page.getByTestId("pdp-fullscreen-button").click();
    await expect(page.getByTestId("pdp-fullscreen-lightbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pdp-fullscreen-lightbox")).toHaveCount(0);
  });

  test("Desktop 1280px EN & AR: inline-start rail, inline-end flyout, zero overflow, closes on Add to Cart / Escape, no lens on 360° tab", async ({
    page,
  }) => {
    const highResPng = await makeHighResPngBase64(page);
    await page.route("**/demo/crops/nordic-front.webp", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: highResPng,
      });
    });

    for (const loc of ["en", "ar"] as const) {
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(`/${loc}/product/nordic-fair-isle-knit-sweater`, {
        waitUntil: "networkidle",
      });

      const rail = page.getByTestId("pdp-thumb-rail");
      const slide = page.locator('[data-testid="pdp-gallery"] [data-slide-index="0"]');
      await expect(rail).toBeVisible();
      await expect(slide).toBeVisible();

      const railBox = (await rail.boundingBox())!;
      const slideBox = (await slide.boundingBox())!;
      if (loc === "en") {
        expect(railBox.x).toBeLessThan(slideBox.x); // rail on left (inline-start)
      } else {
        expect(railBox.x).toBeGreaterThan(slideBox.x); // rail on right (inline-start)
      }

      // Hover shows lens and flyout on inline-end side with zero horizontal overflow
      await page.mouse.move(slideBox.x + slideBox.width / 2, slideBox.y + slideBox.height / 2);
      await expect(page.locator(".pdp-zoom-wrapper")).toHaveAttribute("data-zooming", "true", {
        timeout: 5_000,
      });
      await page.mouse.move(slideBox.x + slideBox.width * 0.4, slideBox.y + slideBox.height * 0.4);
      await page.waitForTimeout(200);

      const flyout = page.getByTestId("pdp-zoom-flyout");
      const flyoutBox = (await flyout.boundingBox())!;
      expect(flyoutBox.width).toBeGreaterThanOrEqual(200);
      if (loc === "en") {
        expect(flyoutBox.x).toBeGreaterThan(slideBox.x + slideBox.width - 2);
      } else {
        expect(flyoutBox.x + flyoutBox.width).toBeLessThan(slideBox.x + 2);
      }

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Overflow with flyout open (${loc} 1280px)`).toBeLessThanOrEqual(1);

      // Move pointer to Add to Cart button -> flyout closes & button remains clickable
      const addToCartBtn = page.getByTestId("pdp-add-to-cart");
      const btnBox = (await addToCartBtn.boundingBox())!;
      await page.mouse.move(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2);
      await expect(page.locator(".pdp-zoom-wrapper")).toHaveAttribute("data-zooming", "false");
      await page.getByTestId("variant-pill-XS").click();
      await expect(addToCartBtn).toBeEnabled();
      await addToCartBtn.click();

      // Switch to interactive/360° tab -> no lens/flyout present
      await page.getByTestId("gallery-tab-interactive").click();
      await expect(page.getByTestId("pdp-zoom-lens")).toHaveCount(0);
      await expect(page.getByTestId("pdp-zoom-flyout")).toHaveCount(0);
      await page.getByTestId("gallery-tab-gallery").click();

      // Thumbnail rail ArrowDown/ArrowUp moves through thumbnails
      const thumb0 = page.getByTestId("gallery-thumb-0");
      await thumb0.focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByTestId("gallery-thumb-1")).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(thumb0).toBeFocused();

      // Click slide opens lightbox; zooming + Escape resets first, second Escape closes
      await slide.click();
      const lightbox = page.getByTestId("pdp-fullscreen-lightbox");
      await expect(lightbox).toBeVisible();
      await page.keyboard.press("+");
      await expect(page.getByTestId("lightbox-stage")).toHaveAttribute("data-zoom", "1.50");
      await page.keyboard.press("Escape");
      await expect(lightbox).toBeVisible();
      await expect(page.getByTestId("lightbox-stage")).toHaveAttribute("data-zoom", "1.00");
      await page.keyboard.press("Escape");
      await expect(lightbox).toHaveCount(0);
    }
  });

  test("Desktop 1024px: flyout or in-frame fallback renders with zero horizontal overflow", async ({
    page,
  }) => {
    const highResPng = await makeHighResPngBase64(page);
    await page.route("**/demo/crops/nordic-front.webp", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: highResPng,
      });
    });

    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });

    const slide = page.locator('[data-testid="pdp-gallery"] [data-slide-index="0"]');
    const box = (await slide.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".pdp-zoom-wrapper")).toHaveAttribute("data-zooming", "true", {
      timeout: 5_000,
    });
    const mode = await page.locator(".pdp-zoom-wrapper").getAttribute("data-zoom-mode");
    expect(["flyout", "in_frame"]).toContain(mode);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("Mobile 390px: tap opens lightbox, double-tap toggles zoom, close restores scroll", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    try {
      await page.goto("/en/product/nordic-fair-isle-knit-sweater", { waitUntil: "networkidle" });

      const slide = page.locator('[data-testid="pdp-gallery"] [data-slide-index="0"]');
      await slide.tap();
      const lightbox = page.getByTestId("pdp-fullscreen-lightbox");
      await expect(lightbox).toBeVisible();
      expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");

      const surface = page.getByTestId("lightbox-surface");
      const box = (await surface.boundingBox())!;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;

      // Double-tap toggles zoom 1x -> 2x
      await surface.dispatchEvent("pointerdown", {
        pointerId: 1,
        pointerType: "touch",
        clientX: cx,
        clientY: cy,
        isPrimary: true,
      });
      await surface.dispatchEvent("pointerup", {
        pointerId: 1,
        pointerType: "touch",
        clientX: cx,
        clientY: cy,
        isPrimary: true,
      });
      await page.waitForTimeout(80);
      await surface.dispatchEvent("pointerdown", {
        pointerId: 2,
        pointerType: "touch",
        clientX: cx,
        clientY: cy,
        isPrimary: true,
      });
      await surface.dispatchEvent("pointerup", {
        pointerId: 2,
        pointerType: "touch",
        clientX: cx,
        clientY: cy,
        isPrimary: true,
      });
      await expect(page.getByTestId("lightbox-stage")).toHaveAttribute("data-zoom", "2.00");

      await page.getByTestId("lightbox-close").click();
      await expect(lightbox).toHaveCount(0);
      expect(await page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
    } finally {
      await context.close();
    }
  });

  test("axe-core WCAG AA check with fullscreen lightbox open (EN & AR)", async ({ page }) => {
    for (const loc of ["en", "ar"] as const) {
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(`/${loc}/product/nordic-fair-isle-knit-sweater`, {
        waitUntil: "networkidle",
      });
      await page.evaluate(() => document.fonts.ready);

      await page.getByTestId("pdp-fullscreen-button").click();
      await expect(page.getByTestId("pdp-fullscreen-lightbox")).toBeVisible();
      await page.waitForTimeout(250);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      const severe = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(
        severe.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
        })),
        `Severe axe violations on ${loc} PDP with lightbox open`,
      ).toEqual([]);

      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pdp-fullscreen-lightbox")).toHaveCount(0);
    }
  });
});
