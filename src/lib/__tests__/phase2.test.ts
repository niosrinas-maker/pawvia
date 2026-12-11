import { describe, expect, it } from "vitest";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { recommendPetSize } from "@/lib/size-guide";
import { applyCatalogFiltersInMemory } from "@/lib/supabase/catalog";
import { buildProductWhatsAppUrl } from "@/lib/whatsapp";
import {
  getAvailableShowcaseModes,
  getDefaultShowcaseMode,
  hasFlatLayMode,
  hasLifestyleMode,
} from "@/components/product/ProductShowcase";

describe("recommendPetSize", () => {
  it("returns incomplete when no measurements or weight are supplied", () => {
    const res = recommendPetSize({ species: "dog" });
    expect(res.status).toBe("incomplete");
    expect(res.recommendedSize).toBeNull();
  });

  it("picks the smallest dog size where all measurements fit", () => {
    const res = recommendPetSize({
      species: "dog",
      neckCm: 26,
      chestCm: 37,
      backLengthCm: 25,
      garmentType: "knitwear",
    });
    expect(res.status).toBe("ok");
    expect(res.recommendedSize).toBe("S");
    expect(res.disagreed).toBe(false);
    expect(res.confidence).toBe("high");
  });

  it("picks the larger size and flags disagreement when dimensions span sizes", () => {
    const res = recommendPetSize({
      species: "cat",
      neckCm: 20, // XS
      chestCm: 37, // M
      backLengthCm: 23, // S
    });
    expect(res.status).toBe("ok");
    expect(res.recommendedSize).toBe("M");
    expect(res.disagreed).toBe(true);
    expect(res.limitingDimension).toBe("chest");
    expect(res.confidence).toBe("medium");
  });

  it("falls back to weight when only weight is provided", () => {
    const res = recommendPetSize({
      species: "dog",
      weightKg: 5.0,
    });
    expect(res.status).toBe("ok");
    expect(res.recommendedSize).toBe("M");
    expect(res.confidence).toBe("weight_only");
  });

  it("upsizes plush coats when near the upper bound of a size", () => {
    const res = recommendPetSize({
      species: "dog",
      chestCm: 38.5, // 98.7% of S max (39)
      garmentType: "plush_coat",
    });
    expect(res.status).toBe("ok");
    expect(res.recommendedSize).toBe("M");
    expect(res.betweenSizesUpsizeSuggested).toBe(true);
  });

  it("returns exceeds_xl when any dimension exceeds XL", () => {
    const res = recommendPetSize({
      species: "dog",
      chestCm: 62,
    });
    expect(res.status).toBe("exceeds_xl");
    expect(res.recommendedSize).toBeNull();
    expect(res.exceededDimensions).toContain("chest");
  });
});

describe("applyCatalogFiltersInMemory", () => {
  it("filters by category, pet, search query, and sorts by price", () => {
    const res = applyCatalogFiltersInMemory(DEMO_PRODUCTS, {
      category: "clothing",
      pet: "cat",
      sort: "price_asc",
    });
    expect(res.totalCount).toBe(2);
    expect(res.products[0]?.slug).toBe("nordic-fair-isle-knit-sweater");
  });

  it("supports bilingual Arabic search queries", () => {
    const res = applyCatalogFiltersInMemory(DEMO_PRODUCTS, {
      q: "قطيفة",
      showDemo: true,
    });
    expect(res.totalCount).toBe(2);
  });
});

describe("buildProductWhatsAppUrl", () => {
  it("prefills product details, KWD price, and area prompt in EN and AR", () => {
    const enUrl = buildProductWhatsAppUrl("en", {
      productName: "Nordic Fair Isle Knit Sweater",
      size: "M",
      colorName: "Black",
      quantity: 2,
      unitPriceKwd: 3.9,
      productUrl: "https://pawvia.kw/en/product/nordic-fair-isle-knit-sweater",
    });
    const decodedEn = decodeURIComponent(enUrl);
    expect(decodedEn).toContain("7.800 KWD");
    expect(decodedEn).toContain("Size: M");
    expect(decodedEn).toContain("Kuwait delivery area");

    const arUrl = buildProductWhatsAppUrl("ar", {
      productName: "كنزة نوردية محبوكة",
      size: "M",
      colorName: "Black",
      quantity: 1,
      unitPriceKwd: 3.9,
      productUrl: "https://pawvia.kw/ar/product/nordic-fair-isle-knit-sweater",
    });
    const decodedAr = decodeURIComponent(arUrl);
    expect(decodedAr).toContain("3.900 د.ك");
    expect(decodedAr).toContain("منطقتي في الكويت");
  });
});

describe("ProductShowcase mode availability", () => {
  it("hides flat_lay mode for on-pet-only Teddy Plush Hooded Harness Coat", () => {
    const teddy = DEMO_PRODUCTS.find((p) => p.slug === "teddy-plush-hooded-harness-coat")!;
    expect(hasFlatLayMode(teddy)).toBe(false);
    expect(hasLifestyleMode(teddy)).toBe(true);
    expect(getAvailableShowcaseModes(teddy)).toEqual(["lifestyle", "interactive_3d"]);
    expect(getDefaultShowcaseMode(teddy)).toBe("interactive_3d");
  });

  it("includes flat_lay, lifestyle, and interactive_3d for Nordic and Pink Bow sweaters", () => {
    const nordic = DEMO_PRODUCTS.find((p) => p.slug === "nordic-fair-isle-knit-sweater")!;
    const pink = DEMO_PRODUCTS.find((p) => p.slug === "pink-cable-knit-pearl-bow-sweater")!;
    expect(getAvailableShowcaseModes(nordic)).toEqual(["flat_lay", "lifestyle", "interactive_3d"]);
    expect(getAvailableShowcaseModes(pink)).toEqual(["flat_lay", "lifestyle", "interactive_3d"]);
    expect(pink.images.side).toBeUndefined();
  });
});
