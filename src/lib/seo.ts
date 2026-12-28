import type { Metadata } from "next";
import { BRAND_NAME_AR, STORE_CONFIG, categoryToUrlSlug } from "@/lib/config";
import { resolveVariantPrices } from "@/lib/pricing";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import type { ProductWithVariants, ReviewRow } from "@/types/db";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

/**
 * Clamp meta descriptions to <= 155 chars cleanly on a word boundary.
 */
export function clampMetaDescription(raw: string, maxLength = 155): string {
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;

  const limit = maxLength - 1;
  const sliced = normalized.slice(0, limit);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(limit * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export interface StoreMetadataInput {
  locale: string;
  /** Route path under /[locale], e.g. "" for home, "/shop", "/product/slug". */
  path: string;
  title: string | { absolute: string };
  description: string;
  /** Set "website" or "article" (Next.js OpenGraphType union). */
  ogType?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
  /** Override canonical path (e.g. unfiltered listing URL when query filters are present). */
  canonicalPath?: string;
  robots?: Metadata["robots"];
  /**
   * True when the route segment has a colocated opengraph-image.tsx + twitter-image.tsx.
   * When true, openGraph.images / twitter.images are omitted so Next.js uses the colocated files.
   */
  usesColocatedOgImage?: boolean;
  /** Explicit image when not using a colocated opengraph-image (defaults to /[locale]/opengraph-image). */
  explicitImage?: {
    url: string;
    alt?: string;
    width?: number;
    height?: number;
  };
}

export function buildStoreMetadata(input: StoreMetadataInput): Metadata {
  const locale = input.locale === "ar" ? "ar" : "en";
  const isArabic = locale === "ar";
  const normalizedPath =
    input.path === "" || input.path === "/"
      ? ""
      : input.path.startsWith("/")
        ? input.path
        : `/${input.path}`;

  const canonical = input.canonicalPath ?? `/${locale}${normalizedPath}`;
  const enPath = `/en${normalizedPath}`;
  const arPath = `/ar${normalizedPath}`;
  const siteName = isArabic ? BRAND_NAME_AR : STORE_CONFIG.brandName;
  const plainTitle =
    typeof input.title === "string"
      ? `${input.title} | ${siteName}`
      : input.title.absolute;
  const clampedDescription = clampMetaDescription(input.description, 155);

  const fallbackImages = !input.usesColocatedOgImage
    ? [
        input.explicitImage ?? {
          url: "/og-brand.png",
          width: 1200,
          height: 630,
          alt: siteName,
        },
      ]
    : undefined;

  const fallbackTwitterImages = !input.usesColocatedOgImage
    ? [input.explicitImage?.url ?? "/og-brand.png"]
    : undefined;

  const baseOg = {
    title: plainTitle,
    description: clampedDescription,
    url: canonical,
    siteName,
    locale: isArabic ? "ar_AR" : "en_US",
    alternateLocale: [isArabic ? "en_US" : "ar_AR"],
    ...(fallbackImages ? { images: fallbackImages } : {}),
  };

  const openGraph: Metadata["openGraph"] =
    input.ogType === "article"
      ? {
          ...baseOg,
          type: "article",
          ...(input.publishedTime ? { publishedTime: input.publishedTime } : {}),
          ...(input.modifiedTime ? { modifiedTime: input.modifiedTime } : {}),
          ...(input.authors ? { authors: input.authors } : {}),
        }
      : {
          ...baseOg,
          type: "website",
        };

  return {
    title: input.title,
    description: clampedDescription,
    ...(input.robots ? { robots: input.robots } : {}),
    alternates: {
      canonical,
      languages: {
        en: enPath,
        ar: arPath,
        "x-default": enPath,
      },
    },
    openGraph,
    twitter: {
      card: "summary_large_image",
      title: plainTitle,
      description: clampedDescription,
      ...(fallbackTwitterImages ? { images: fallbackTwitterImages } : {}),
    },
  };
}

export function buildHomeJsonLd(locale: string) {
  const siteUrl = getSiteUrl();
  const isArabic = locale === "ar";
  const brandName = isArabic ? BRAND_NAME_AR : STORE_CONFIG.brandName;
  const instagramUrl = process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim();
  const whatsappUrl = buildWhatsAppUrl(locale);

  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: brandName,
    alternateName: isArabic ? STORE_CONFIG.brandName : BRAND_NAME_AR,
    url: `${siteUrl}/${locale}`,
    logo: `${siteUrl}/brand/pawvia-logo.jpg`,
    ...(instagramUrl ? { sameAs: [instagramUrl] } : {}),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      areaServed: "KW",
      availableLanguage: ["English", "Arabic"],
      url: whatsappUrl,
    },
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    url: `${siteUrl}/${locale}`,
    name: brandName,
    inLanguage: locale,
    publisher: { "@id": `${siteUrl}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/${locale}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return [organization, website];
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildProductJsonLd(params: {
  product: ProductWithVariants;
  locale: string;
  categoryLabel: string;
  images: string[];
  reviews: ReviewRow[];
  ratingSummary: { avg_rating: number; review_count: number } | null;
}) {
  const { product, locale, categoryLabel, images, reviews, ratingSummary } = params;
  const siteUrl = getSiteUrl();
  const isArabic = locale === "ar";
  const brandName = isArabic ? BRAND_NAME_AR : STORE_CONFIG.brandName;
  const name = isArabic ? product.name_ar : product.name_en;
  const description = isArabic ? product.description_ar : product.description_en;

  const hasSale =
    typeof product.sale_price_kwd === "number" && product.sale_price_kwd < product.price_kwd;
  const effectivePrice = hasSale && product.sale_price_kwd !== null
    ? product.sale_price_kwd
    : product.price_kwd;

  const variants = product.product_variants ?? [];
  const variantPrices = variants.map((v) => resolveVariantPrices(product, v).effectivePriceKwd);
  const minVariantPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : effectivePrice;
  const maxVariantPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : effectivePrice;
  const hasPriceRange = variants.length > 1 && minVariantPrice < maxVariantPrice;

  const totalStock = variants.reduce((sum, v) => sum + v.stock_qty, 0);
  const shippingRateKwd =
    minVariantPrice >= STORE_CONFIG.freeDeliveryThresholdKwd
      ? 0
      : STORE_CONFIG.standardDeliveryFeeKwd;

  const reviewCount = ratingSummary?.review_count ?? 0;
  const avgRating = reviewCount >= 1 && ratingSummary ? ratingSummary.avg_rating : null;

  const productUrl = `${siteUrl}/${locale}/product/${product.slug}`;
  const categoryUrl = `${siteUrl}/${locale}/shop/${categoryToUrlSlug(product.category)}`;
  const priceValidUntilYear = new Date().getUTCFullYear() + 1;

  const absoluteImages = images.map((img) => (img.startsWith("http") ? img : `${siteUrl}${img}`));

  const reviewEntities =
    reviewCount >= 1 && reviews.length > 0
      ? reviews.slice(0, 5).map((r) => ({
          "@type": "Review",
          author: {
            "@type": "Person",
            name: r.author_name,
          },
          datePublished: r.created_at.slice(0, 10),
          name: r.title,
          reviewBody: r.body,
          reviewRating: {
            "@type": "Rating",
            ratingValue: r.rating,
            bestRating: 5,
            worstRating: 1,
          },
        }))
      : undefined;

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    description,
    sku: product.sku,
    category: categoryLabel,
    brand: {
      "@type": "Brand",
      name: brandName,
    },
    image: absoluteImages,
    url: productUrl,
    ...(avgRating !== null && reviewCount >= 1
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: avgRating,
            reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(reviewEntities ? { review: reviewEntities } : {}),
    offers: hasPriceRange
      ? {
          "@type": "AggregateOffer",
          url: productUrl,
          priceCurrency: "KWD",
          lowPrice: minVariantPrice.toFixed(3),
          highPrice: maxVariantPrice.toFixed(3),
          offerCount: variants.length,
          availability:
            totalStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          ...(hasSale ? { priceValidUntil: `${priceValidUntilYear}-12-31` } : {}),
          seller: {
            "@type": "Organization",
            name: brandName,
          },
          shippingDetails: {
            "@type": "OfferShippingDetails",
            shippingRate: {
              "@type": "MonetaryAmount",
              value: shippingRateKwd.toFixed(3),
              currency: "KWD",
            },
            shippingDestination: {
              "@type": "DefinedRegion",
              addressCountry: "KW",
            },
            deliveryTime: {
              "@type": "ShippingDeliveryTime",
              handlingTime: {
                "@type": "QuantitativeValue",
                minValue: 0,
                maxValue: 1,
                unitCode: "DAY",
              },
              transitTime: {
                "@type": "QuantitativeValue",
                minValue: 0,
                maxValue: 1,
                unitCode: "DAY",
              },
            },
          },
          hasMerchantReturnPolicy: {
            "@type": "MerchantReturnPolicy",
            applicableCountry: "KW",
            returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
            merchantReturnDays: 7,
            returnMethod: "https://schema.org/ReturnByMail",
            returnFees: "https://schema.org/ReturnShippingFees",
          },
        }
      : {
          "@type": "Offer",
          url: productUrl,
          priceCurrency: "KWD",
          price: minVariantPrice.toFixed(3),
          availability:
            totalStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          itemCondition: "https://schema.org/NewCondition",
          ...(hasSale ? { priceValidUntil: `${priceValidUntilYear}-12-31` } : {}),
          seller: {
            "@type": "Organization",
            name: brandName,
          },
          shippingDetails: {
            "@type": "OfferShippingDetails",
            shippingRate: {
              "@type": "MonetaryAmount",
              value: shippingRateKwd.toFixed(3),
              currency: "KWD",
            },
            shippingDestination: {
              "@type": "DefinedRegion",
              addressCountry: "KW",
            },
            deliveryTime: {
              "@type": "ShippingDeliveryTime",
              handlingTime: {
                "@type": "QuantitativeValue",
                minValue: 0,
                maxValue: 1,
                unitCode: "DAY",
              },
              transitTime: {
                "@type": "QuantitativeValue",
                minValue: 0,
                maxValue: 1,
                unitCode: "DAY",
              },
            },
          },
          hasMerchantReturnPolicy: {
            "@type": "MerchantReturnPolicy",
            applicableCountry: "KW",
            returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
            merchantReturnDays: 7,
            returnMethod: "https://schema.org/ReturnByMail",
            returnFees: "https://schema.org/ReturnShippingFees",
          },
        },
  };

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isArabic ? "الرئيسية" : "Home", url: `${siteUrl}/${locale}` },
    { name: categoryLabel, url: categoryUrl },
    { name, url: productUrl },
  ]);

  return { productJsonLd, breadcrumbJsonLd };
}
