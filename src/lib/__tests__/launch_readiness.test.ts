import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts, stripDemoPrefix } from "@/lib/demo-filter";
import { roundKwd } from "@/lib/pricing";
import { recommendPetSize, resolveEffectiveSizeChart } from "@/lib/size-guide";
import { computeCountsFromProducts } from "@/lib/supabase/counts";
import { getCategoryVariantSchema } from "@/lib/variants";

describe("Launch-Readiness: Rating View, Size Charts, Variants & Demo Filtering", () => {
  it("0007_launch_readiness.sql defines product_rating_summary view over approved reviews", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0007_launch_readiness.sql"),
      "utf8",
    );
    expect(sql).toContain("CREATE OR REPLACE VIEW public.product_rating_summary");
    expect(sql).toContain("WHERE r.status = 'approved'");
    expect(sql).toContain("GRANT SELECT ON public.product_rating_summary TO anon, authenticated");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS size_chart jsonb");
  });

  it("filterLaunchProducts hides placeholder demo items and strips demo copy when showDemo=false", () => {
    const hiddenMode = filterLaunchProducts(DEMO_PRODUCTS, false);
    expect(hiddenMode.length).toBe(3);
    for (const p of hiddenMode) {
      expect(p.description_en.startsWith("Demo item")).toBe(false);
      expect(p.description_ar.startsWith("منتج تجريبي")).toBe(false);
    }

    const counts = computeCountsFromProducts(hiddenMode);
    expect(counts.pets.bird).toBe(0);
    expect(counts.pets.small_pet).toBe(0);
    expect(counts.categories.clothing).toBe(3);
    expect(counts.categories.bowls_feeders).toBe(0);

    const visibleDemoMode = filterLaunchProducts(DEMO_PRODUCTS, true);
    expect(visibleDemoMode.length).toBe(12);
    expect(stripDemoPrefix("Demo item — Soft fleece coat")).toBe("Soft fleece coat");
    expect(stripDemoPrefix("منتج تجريبي — معطف دافئ")).toBe("معطف دافئ");
  });

  it("recommendPetSize uses per-product size_chart when present and falls back to generic when null", () => {
    // Tighter product-specific chart: M chest max is 41cm, L is 48cm
    const tightChart = {
      XS: { neck_cm: 20, chest_cm: 29, back_length_cm: 19 },
      S: { neck_cm: 24, chest_cm: 35, back_length_cm: 24 },
      M: { neck_cm: 28, chest_cm: 41, back_length_cm: 29 },
      L: { neck_cm: 33, chest_cm: 48, back_length_cm: 35 },
      XL: { neck_cm: 38, chest_cm: 55, back_length_cm: 41 },
    };

    const resolvedProduct = resolveEffectiveSizeChart("dog", tightChart);
    expect(resolvedProduct.isProductSpecific).toBe(true);
    expect(resolvedProduct.rows[2]?.maxChestCm).toBe(41);

    // Chest 43cm fits generic Dog M (<=45cm), but requires L (<=48cm) on tightChart
    const genericResult = recommendPetSize({
      species: "dog",
      chestCm: 43,
      productSizeChart: null,
    });
    expect(genericResult.recommendedSize).toBe("M");

    const productResult = recommendPetSize({
      species: "dog",
      chestCm: 43,
      productSizeChart: tightChart,
    });
    expect(productResult.recommendedSize).toBe("L");
  });

  it("assigns category-appropriate variant schemas (clothing sizes vs bowl capacities vs one-size options)", () => {
    const clothing = getCategoryVariantSchema("clothing");
    expect(clothing.presetOptions).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(clothing.requiresExplicitSelection).toBe(true);

    const bowls = getCategoryVariantSchema("bowls_feeders");
    expect(bowls.optionLabelEn).toBe("Capacity");
    expect(bowls.presetOptions).toContain("500ml");
    expect(bowls.presetOptions).not.toContain("XL");

    const toys = getCategoryVariantSchema("toys");
    expect(toys.presetOptions).toContain("One Size");
    expect(toys.presetOptions).not.toContain("XS");
  });

  it("backfills hero demo products to direct pre-cropped WebP derivatives without 2-up collages", () => {
    const heroDemo = filterLaunchProducts(DEMO_PRODUCTS, false);
    for (const p of heroDemo) {
      expect(typeof p.images.main).toBe("string");
      const mainUrl = String(p.images.main);
      expect(mainUrl).toContain("/demo/crops/");
      expect(mainUrl).not.toContain("2angles");
      expect(mainUrl).not.toContain("collage");
      expect(existsSync(path.join(process.cwd(), "public", mainUrl.replace(/^\//, "")))).toBe(true);
    }

    const sql8 = readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0008_mobile_lcp_and_crops.sql"),
      "utf8",
    );
    expect(sql8).toContain("/demo/crops/nordic-front.webp");

    // Combined Complete the Look bundle price math (Nordic 3.900 + Collar 2.750 with 15% off)
    const combinedOriginal = roundKwd(3.9 + 2.75);
    const combinedSavings = roundKwd((combinedOriginal * 15) / 100);
    expect(roundKwd(combinedOriginal - combinedSavings)).toBe(5.652);
  });
});
