import { describe, expect, it } from "vitest";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { buildCartItemPayload } from "@/lib/pricing";
import { buildProductJsonLd } from "@/lib/seo";
import { computeCountsFromProducts } from "@/lib/supabase/counts";
import type { ProductWithVariants } from "@/types/db";

describe("Audit fixes verification", () => {
  it("buildCartItemPayload preserves variant overrides, express eligibility, rewards, and dimensions", () => {
    const base = structuredClone(DEMO_PRODUCTS[0]!);
    base.express_eligible = true;
    base.reward_points = 42;
    base.is_subscribable = true;
    base.subscription_discount_percent = 12;

    const variant = {
      ...base.product_variants[0]!,
      price_kwd: 9.0,
      sale_price_kwd: 7.25,
      dimension_label: "60 x 45 cm",
    };

    const payload = buildCartItemPayload({
      product: base,
      variant,
      imageUrl: "/demo/crops/nordic-front.webp",
      purchaseType: "subscription",
      intervalWeeks: 4,
    });

    expect(payload.unitPriceKwd).toBe(7.25);
    expect(payload.expressEligible).toBe(true);
    expect(payload.rewardPointsOverride).toBe(42);
    expect(payload.dimensionLabel).toBe("60 x 45 cm");
    expect(payload.isSubscribable).toBe(true);
    expect(payload.subscriptionDiscountPercent).toBe(12);
    expect(payload.purchaseType).toBe("subscription");
    expect(payload.intervalWeeks).toBe(4);
  });

  it("computeCountsFromProducts skips active products whose variants are all out of stock", () => {
    const inStockProduct: ProductWithVariants = {
      ...structuredClone(DEMO_PRODUCTS[0]!),
      category: "clothing",
      pet_types: ["dog"],
    };
    const soldOutProduct: ProductWithVariants = {
      ...structuredClone(DEMO_PRODUCTS[1]!),
      category: "toys",
      pet_types: ["cat"],
      product_variants: DEMO_PRODUCTS[1]!.product_variants.map((v) => ({
        ...v,
        stock_qty: 0,
      })),
    };

    const counts = computeCountsFromProducts([inStockProduct, soldOutProduct]);
    expect(counts.totalActive).toBe(1);
    expect(counts.categories.clothing).toBe(1);
    expect(counts.categories.toys).toBe(0);
    expect(counts.pets.cat).toBe(0);
  });

  it("buildProductJsonLd includes shippingDetails, merchant returns, and priceValidUntil on AggregateOffer", () => {
    const multiPriceProduct = structuredClone(DEMO_PRODUCTS[0]!);
    multiPriceProduct.product_variants = [
      { ...multiPriceProduct.product_variants[0]!, price_kwd: 5.0, sale_price_kwd: 3.9 },
      { ...multiPriceProduct.product_variants[1]!, price_kwd: 7.5, sale_price_kwd: 6.2 },
    ];

    const { productJsonLd } = buildProductJsonLd({
      product: multiPriceProduct,
      locale: "en",
      categoryLabel: "Clothing",
      images: ["/demo/crops/nordic-front.webp"],
      reviews: [],
      ratingSummary: null,
    });

    const offers = productJsonLd.offers as Record<string, unknown>;
    expect(offers["@type"]).toBe("AggregateOffer");
    expect(offers.lowPrice).toBe("3.900");
    expect(offers.highPrice).toBe("6.200");
    expect(offers.priceValidUntil).toBeTruthy();
    expect(offers.shippingDetails).toBeTruthy();
    expect(offers.hasMerchantReturnPolicy).toBeTruthy();
  });
});
