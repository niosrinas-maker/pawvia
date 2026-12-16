import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveChosenVariant } from "@/components/product/VariantPicker";
import { STORE_CONFIG } from "@/lib/config";
import { DEMO_COLLECTIONS, DEMO_PET_TIPS, DEMO_PRODUCTS } from "@/lib/demo-data";
import { calculateBundleDiscount, roundKwd } from "@/lib/pricing";
import {
  computeCollectionCounts,
  doesProductMatchCollectionFilter,
} from "@/lib/supabase/collections";

describe("Prompt B — Collections, VariantPicker & Merchandising", () => {
  it("computes visible collection counts respecting SHOW_DEMO and stock", () => {
    const launchCounts = computeCollectionCounts(DEMO_COLLECTIONS, DEMO_PRODUCTS, false);
    // In launch mode (showDemo=false), 3 imaged demo items remain active: 3 dog, 2 cat, 3 winter
    expect(launchCounts["dogs"]).toBe(3);
    expect(launchCounts["cats"]).toBe(2);
    expect(launchCounts["winter-knitwear"]).toBe(3);
    expect(launchCounts["collars-leashes"]).toBe(0);
    expect(launchCounts["orthopedic-beds"]).toBe(0);
    expect(launchCounts["interactive-toys"]).toBe(0);

    // When showDemo=true, collars-leashes becomes 3
    const demoCounts = computeCollectionCounts(DEMO_COLLECTIONS, DEMO_PRODUCTS, true);
    expect(demoCounts["collars-leashes"]).toBe(3);
    expect(STORE_CONFIG.showEmptyCollections).toBe(false);
  });

  it("matches products against multi-key collection filters accurately", () => {
    const winterCol = DEMO_COLLECTIONS.find((c) => c.slug === "winter-knitwear")!;
    const nordic = DEMO_PRODUCTS.find((p) => p.slug === "nordic-fair-isle-knit-sweater")!;
    const collar = DEMO_PRODUCTS.find((p) => p.slug === "paw-tag-soft-collar")!;

    expect(doesProductMatchCollectionFilter(nordic, winterCol.filter)).toBe(true);
    expect(doesProductMatchCollectionFilter(collar, winterCol.filter)).toBe(false);
  });

  it("requires explicit size on multi-variant clothing and auto-selects single-option accessories", () => {
    const nordic = DEMO_PRODUCTS.find((p) => p.slug === "nordic-fair-isle-knit-sweater")!;
    const collar = DEMO_PRODUCTS.find((p) => p.slug === "paw-tag-soft-collar")!;

    const unresolvedNordic = resolveChosenVariant(nordic, "#1B1B1B", "");
    expect(unresolvedNordic.requiresExplicitSize).toBe(true);
    expect(unresolvedNordic.chosenVariant).toBeNull();

    const resolvedNordic = resolveChosenVariant(nordic, "#1B1B1B", "M");
    expect(resolvedNordic.chosenVariant?.size).toBe("M");

    const resolvedCollar = resolveChosenVariant(collar, "#F299A9", "");
    expect(resolvedCollar.singleOptionOnly).toBe(true);
    expect(resolvedCollar.requiresExplicitSize).toBe(false);
    expect(resolvedCollar.chosenVariant?.size).toBe("Adjustable (One Size)");
  });

  it("computes BundleSpotlight discount with lib/pricing", () => {
    const nordic = DEMO_PRODUCTS.find((p) => p.slug === "nordic-fair-isle-knit-sweater")!;
    const collar = DEMO_PRODUCTS.find((p) => p.slug === "paw-tag-soft-collar")!;
    const nordicPrice = nordic.sale_price_kwd ?? nordic.price_kwd; // 3.900
    const collarPrice = collar.sale_price_kwd ?? collar.price_kwd; // 2.750

    const { bundleDiscountKwd } = calculateBundleDiscount([
      {
        productId: nordic.id,
        unitPriceKwd: nordicPrice,
        quantity: 1,
        bundleWith: nordic.bundle_with,
        bundleDiscountPercent: nordic.bundle_discount_percent,
      },
      {
        productId: collar.id,
        unitPriceKwd: collarPrice,
        quantity: 1,
        bundleWith: collar.bundle_with,
        bundleDiscountPercent: collar.bundle_discount_percent,
      },
    ]);

    expect(bundleDiscountKwd).toBe(roundKwd((3.9 + 2.75) * 0.15));
  });

  it("enforces <= 24 char key_spec and keeps migration 0012 + pet_tips free of banned AR copy", () => {
    for (const p of DEMO_PRODUCTS) {
      if (p.key_spec_en) expect(p.key_spec_en.length).toBeLessThanOrEqual(24);
      if (p.key_spec_ar) expect(p.key_spec_ar.length).toBeLessThanOrEqual(24);
    }

    const migrationSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0012_v2_home.sql"),
      "utf8",
    );
    const bannedTerms = ["حمّالة صدر", "حمالة صدر", "مربي الحيوانات", "قلنسوة", "باوفيا"];
    for (const term of bannedTerms) {
      expect(migrationSql).not.toContain(term);
      for (const tip of DEMO_PET_TIPS) {
        expect(tip.title_ar).not.toContain(term);
        expect(tip.body_ar).not.toContain(term);
      }
      for (const col of DEMO_COLLECTIONS) {
        expect(col.title_ar).not.toContain(term);
        expect(col.hook_ar).not.toContain(term);
      }
    }
  });
});
