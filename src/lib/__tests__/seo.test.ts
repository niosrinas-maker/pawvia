import { describe, expect, it } from "vitest";
import {
  categoryToUrlSlug,
  LEGACY_UNDERSCORE_CATEGORY_SLUGS,
  urlSlugToCategory,
} from "@/lib/config";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { localizeColorName } from "@/lib/format/colors";
import {
  buildBreadcrumbJsonLd,
  buildHomeJsonLd,
  buildProductJsonLd,
  buildStoreMetadata,
  clampMetaDescription,
} from "@/lib/seo";

describe("SEO & Category URL Slug helpers", () => {
  it("maps category enums to hyphenated URL slugs and back cleanly", () => {
    expect(categoryToUrlSlug("collars_leashes")).toBe("collars-leashes");
    expect(categoryToUrlSlug("bowls_feeders")).toBe("bowls-feeders");
    expect(categoryToUrlSlug("beds_grooming")).toBe("beds-grooming");

    expect(urlSlugToCategory("collars-leashes")).toBe("collars_leashes");
    expect(urlSlugToCategory("bowls-feeders")).toBe("bowls_feeders");
    expect(urlSlugToCategory("beds-grooming")).toBe("beds_grooming");
    expect(urlSlugToCategory("collars_leashes")).toBeNull();
    expect(LEGACY_UNDERSCORE_CATEGORY_SLUGS.map((x) => x.legacy)).toEqual([
      "collars_leashes",
      "bowls_feeders",
      "beds_grooming",
    ]);
  });

  it("clamps meta descriptions cleanly to <= 155 characters", () => {
    const longText =
      "Pawvia brings warm boutique knitwear, cozy fleece hoodies, durable collars, and everyday pet essentials with fast same-day or next-day Kuwait delivery across all six governorates.";
    const clamped = clampMetaDescription(longText);
    expect(clamped.length).toBeLessThanOrEqual(155);
    expect(clamped.endsWith("…")).toBe(true);
  });

  it("builds self-canonical, en/ar/x-default hreflang, OpenGraph, and Twitter metadata", () => {
    const meta = buildStoreMetadata({
      locale: "ar",
      path: "/shop/clothing",
      title: "الملابس والأزياء الشتوية",
      description: "تسوّق كنزات محبوكة دافئة ومعاطف قطيفة للكلاب والقطط في الكويت.",
      usesColocatedOgImage: true,
    });

    expect(meta.alternates?.canonical).toBe("/ar/shop/clothing");
    expect(meta.alternates?.languages).toEqual({
      en: "/en/shop/clothing",
      ar: "/ar/shop/clothing",
      "x-default": "/en/shop/clothing",
    });
    expect(meta.openGraph?.url).toBe("/ar/shop/clothing");
    expect(meta.openGraph?.locale).toBe("ar_AR");
    expect(meta.openGraph?.siteName).toBe("بافيا");
    expect(meta.twitter?.title).toContain("بافيا");

    const enMeta = buildStoreMetadata({
      locale: "en",
      path: "/shop/clothing",
      title: "Clothing",
      description: "Shop cozy pet sweaters in Kuwait.",
    });
    expect(enMeta.openGraph?.locale).toBe("en_US");
  });

  it("builds Organization + WebSite JSON-LD and Product + Offer + Return/Shipping JSON-LD without fake reviews", () => {
    const [org, site] = buildHomeJsonLd("en");
    expect(org["@type"]).toBe("Organization");
    expect(site["@type"]).toBe("WebSite");

    const nordic = DEMO_PRODUCTS[0]!;
    const { productJsonLd, breadcrumbJsonLd } = buildProductJsonLd({
      product: nordic,
      locale: "en",
      categoryLabel: "Clothing & Winter Wear",
      images: ["/demo/crops/nordic-front.webp"],
      reviews: [],
      ratingSummary: null,
    });

    expect(breadcrumbJsonLd["@type"]).toBe("BreadcrumbList");
    expect(productJsonLd["@type"]).toBe("Product");
    const offers = productJsonLd.offers as Record<string, unknown>;
    expect(offers["@type"]).toBe("Offer");
    expect(offers.priceCurrency).toBe("KWD");
    expect(offers.price).toBe("3.900");
    // Must omit priceValidUntil when no real sale end date exists
    expect(offers.priceValidUntil).toBeUndefined();
    expect((offers.shippingDetails as Record<string, unknown>)["@type"]).toBe("OfferShippingDetails");
    const returnPolicy = offers.hasMerchantReturnPolicy as Record<string, unknown>;
    expect(returnPolicy["@type"]).toBe("MerchantReturnPolicy");
    expect(returnPolicy.merchantReturnDays).toBe(7);
    expect(returnPolicy.refundType).toBe("https://schema.org/ExchangeRefund");
    expect(returnPolicy.merchantReturnLink).toMatch(/\/en\/returns$/);
    expect(productJsonLd.aggregateRating).toBeUndefined();
    expect(productJsonLd.review).toBeUndefined();

    // Emits priceValidUntil only when a real saleEndsAt date is passed
    const { productJsonLd: datedSaleJsonLd } = buildProductJsonLd({
      product: nordic,
      locale: "en",
      categoryLabel: "Clothing & Winter Wear",
      images: ["/demo/crops/nordic-front.webp"],
      reviews: [],
      ratingSummary: null,
      saleEndsAt: "2027-01-31T23:59:59Z",
    });
    expect((datedSaleJsonLd.offers as Record<string, unknown>).priceValidUntil).toBe("2027-01-31");

    // Multi-price variants emit AggregateOffer with lowPrice / highPrice
    const multiPriceProduct = {
      ...nordic,
      product_variants: nordic.product_variants.map((v, i) => ({
        ...v,
        price_kwd: i === 0 ? 4.0 : 6.0,
        sale_price_kwd: null,
      })),
    };
    const { productJsonLd: aggJsonLd } = buildProductJsonLd({
      product: multiPriceProduct,
      locale: "en",
      categoryLabel: "Clothing & Winter Wear",
      images: ["/demo/crops/nordic-front.webp"],
      reviews: [],
      ratingSummary: null,
    });
    const aggOffers = aggJsonLd.offers as Record<string, unknown>;
    expect(aggOffers["@type"]).toBe("AggregateOffer");
    expect(aggOffers.lowPrice).toBe("4.000");
    expect(aggOffers.highPrice).toBe("6.000");

    const { productJsonLd: reviewedJsonLd } = buildProductJsonLd({
      product: nordic,
      locale: "en",
      categoryLabel: "Clothing & Winter Wear",
      images: ["/demo/crops/nordic-front.webp"],
      reviews: [
        {
          id: "rev-1",
          product_id: nordic.id,
          user_id: "u1",
          author_name: "Noura",
          rating: 5,
          title: "Cozy fit",
          body: "Perfect for Kuwait winter nights.",
          pet_name: "Mishmish",
          pet_photo_urls: [],
          is_verified_purchase: true,
          status: "approved",
          created_at: "2026-12-01T10:00:00Z",
        },
      ],
      ratingSummary: { avg_rating: 5, review_count: 1 },
    });

    expect(reviewedJsonLd.aggregateRating?.ratingValue).toBe(5);
    expect(reviewedJsonLd.aggregateRating?.reviewCount).toBe(1);
    expect(reviewedJsonLd.review).toHaveLength(1);
  });

  it("builds BreadcrumbList and localizes swatch color names", () => {
    const bc = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://pawvia.kw/en" },
      { name: "Shop", url: "https://pawvia.kw/en/shop" },
    ]);
    expect(bc.itemListElement).toHaveLength(2);
    expect(localizeColorName("Black", "ar")).toBe("أسود");
    expect(localizeColorName("Pink", "en")).toBe("Pink");
  });
});
