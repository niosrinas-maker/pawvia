import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOrderedGallerySlides } from "@/components/product/ProductGallery";
import { isProductSpin360Qualified } from "@/components/product/Spin360Viewer";
import { STORE_CONFIG } from "@/lib/config";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { cmToInches, formatDimensionsPair, inchesToCm } from "@/lib/format/dimensions";
import { doesProductFitParam, findBestPetSize } from "@/lib/size-finder";
import { SEEDED_BREEDS } from "@/lib/size-finder-breeds";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";

describe("Prompt C — Size Finder, Dimensions, Gallery & Spin360", () => {
  const nordic = DEMO_PRODUCTS[0]!;
  const frenchBulldog = SEEDED_BREEDS.find((b) => b.slug === "french-bulldog")!;
  const pomeranian = SEEDED_BREEDS.find((b) => b.slug === "pomeranian")!;

  it("handles missing inputs, breed-only, weight override, between sizes & above XL", () => {
    expect(findBestPetSize({ species: "dog" }).status).toBe("incomplete");

    // Breed-only: French Bulldog chest 52cm / back 35cm -> XL in nordic chart
    const breedRes = findBestPetSize({
      species: "dog",
      breed: frenchBulldog,
      productSizeChart: nordic.size_chart,
      garmentType: "knitwear",
    });
    expect(breedRes.status).toBe("apparel_match");
    if (breedRes.status === "apparel_match") {
      expect(breedRes.source).toBe("breed");
      expect(breedRes.recommendation.recommendedSize).toBe("XL");
    }

    // Weight overrides breed: French Bulldog breed selected, but user enters weight 1.8 kg -> XS
    const weightOverride = findBestPetSize({
      species: "dog",
      breed: frenchBulldog,
      weightKg: 1.8,
      productSizeChart: nordic.size_chart,
    });
    expect(weightOverride.status).toBe("apparel_match");
    if (weightOverride.status === "apparel_match") {
      expect(weightOverride.source).toBe("weight");
      expect(weightOverride.recommendation.recommendedSize).toBe("XS");
    }

    // Between sizes / disagreeing dimensions + plush coat size-up
    const disagree = findBestPetSize({
      species: "dog",
      breed: pomeranian,
      neckCm: 22,
      chestCm: 39, // XS neck vs M chest (43 ceiling)
      garmentType: "knitwear",
      productSizeChart: nordic.size_chart,
    });
    expect(disagree.status).toBe("apparel_match");
    if (disagree.status === "apparel_match") {
      expect(disagree.betweenSizes).toBe(true);
      expect(disagree.recommendation.recommendedSize).toBe("M");
    }

    const plushNearUpper = findBestPetSize({
      species: "dog",
      breed: pomeranian,
      neckCm: 22,
      chestCm: 41, // near 43 ceiling on M -> plush coat upsizes to L
      garmentType: "plush_coat",
      productSizeChart: nordic.size_chart,
    });
    expect(plushNearUpper.status).toBe("apparel_match");
    if (plushNearUpper.status === "apparel_match") {
      expect(plushNearUpper.betweenSizes).toBe(true);
      expect(plushNearUpper.recommendation.recommendedSize).toBe("L");
    }

    // Above XL
    const exceeds = findBestPetSize({
      species: "dog",
      chestCm: 85,
      productSizeChart: nordic.size_chart,
    });
    expect(exceeds.status).toBe("apparel_exceeds");
  });

  it("matches orthopedic/lounge bed dimension variants with bedClearanceCm", () => {
    const bedVariants: ProductVariantRow[] = [
      {
        id: "b1",
        product_id: "bed-1",
        size: "Medium",
        dimension_label: "28L x 20W in",
        length_cm: 71,
        width_cm: 51,
        height_cm: 18,
        color_name: "Oat",
        color_hex: "#EADBC8",
        stock_qty: 4,
        sku: "BED-M",
        low_stock_threshold: 2,
      },
      {
        id: "b2",
        product_id: "bed-1",
        size: "Large",
        dimension_label: "36L x 24W in",
        length_cm: 91,
        width_cm: 61,
        height_cm: 20,
        color_name: "Oat",
        color_hex: "#EADBC8",
        stock_qty: 3,
        sku: "BED-L",
        low_stock_threshold: 2,
      },
    ];

    // French Bulldog typical length 58cm + 15cm clearance = 73cm -> picks 91cm (Large)
    const bedMatch = findBestPetSize({
      species: "dog",
      breed: frenchBulldog,
      variants: bedVariants,
      bedClearanceCm: 15,
      unit: "in",
      locale: "en",
    });
    expect(bedMatch.status).toBe("bed_match");
    if (bedMatch.status === "bed_match") {
      expect(bedMatch.recommendedVariant.id).toBe("b2");
      expect(bedMatch.dimensionPrimary).toBe("36L x 24W in");
    }

    // Pomeranian typical length 40cm + 15cm = 55cm -> picks 71cm (Medium)
    const smallBedMatch = findBestPetSize({
      species: "dog",
      breed: pomeranian,
      variants: bedVariants,
      bedClearanceCm: 15,
      unit: "in",
      locale: "en",
    });
    expect(smallBedMatch.status).toBe("bed_match");
    if (smallBedMatch.status === "bed_match") {
      expect(smallBedMatch.recommendedVariant.id).toBe("b1");
    }
  });

  it("converts units and formats primary/secondary dimensions accurately", () => {
    expect(cmToInches(25.4)).toBe(10);
    expect(inchesToCm(10)).toBe(25.4);
    const fmtIn = formatDimensionsPair({
      lengthCm: 76.2,
      widthCm: 50.8,
      heightCm: null,
      unit: "in",
      locale: "en",
    });
    expect(fmtIn.primary).toBe("30L x 20W in");
    expect(fmtIn.secondary).toBe("76.2L x 50.8W cm");
  });

  it("orders PDP gallery slides and enforces MIN_SPIN_FRAMES=12 for 360 mode", () => {
    expect(STORE_CONFIG.minSpinFrames).toBe(12);
    expect(isProductSpin360Qualified(nordic)).toBe(false);

    const with12Frames: ProductWithVariants = {
      ...nordic,
      product_media: Array.from({ length: 12 }, (_, idx) => ({
        id: `sf-${idx}`,
        product_id: nordic.id,
        kind: "spin_frame" as const,
        url: `/demo/crops/nordic-front.webp?f=${idx}`,
        alt_en: "",
        alt_ar: "",
        color_hex: null,
        variant_id: null,
        sort_order: idx,
        created_at: "2026-12-01T00:00:00Z",
      })),
    };
    expect(isProductSpin360Qualified(with12Frames)).toBe(true);

    const slides = buildOrderedGallerySlides(nordic, "#1B1B1B", "en");
    expect(slides.length).toBeGreaterThanOrEqual(4);
    expect(slides[0]?.kind).toBe("main");
  });

  it("matches doesProductFitParam against in-stock variant size or dimension label", () => {
    expect(doesProductFitParam(nordic, "M")).toBe(true);
    expect(doesProductFitParam(nordic, "XXL")).toBe(false);
  });

  it("keeps 0013 migration & 25 seeded breeds free of banned Arabic terms", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0013_v2_pdp.sql"),
      "utf8",
    );
    const bannedTerms = ["حمّالة صدر", "حمالة صدر", "مربي الحيوانات", "قلنسوة", "باوفيا"];
    for (const term of bannedTerms) {
      expect(sql).not.toContain(term);
      for (const breed of SEEDED_BREEDS) {
        expect(breed.name_ar).not.toContain(term);
      }
    }
    expect(SEEDED_BREEDS.length).toBeGreaterThanOrEqual(25);
    expect(SEEDED_BREEDS.every((b) => b.is_verified === false)).toBe(true);
  });
});
