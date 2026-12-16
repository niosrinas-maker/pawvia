"use client";

import { Plus, ShoppingBag, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { resolveImageUrl } from "@/lib/images";
import { calculateBundleDiscount, roundKwd } from "@/lib/pricing";
import type { BundleSpotlightPair } from "@/lib/supabase/collections";
import { useShopStore } from "@/store/shop";
import type { ProductWithVariants } from "@/types/db";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { useToast } from "@/components/ui/Toast";

interface BundleSpotlightProps {
  pairs: BundleSpotlightPair[];
  locale: AppLocale | string;
}

function getEffectiveUnitPrice(product: ProductWithVariants): number {
  return typeof product.sale_price_kwd === "number" &&
    product.sale_price_kwd < product.price_kwd
    ? product.sale_price_kwd
    : product.price_kwd;
}

function pickDefaultInStockVariant(product: ProductWithVariants) {
  const variants = product.product_variants ?? [];
  return variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
}

export function BundleSpotlight({ pairs, locale }: BundleSpotlightProps) {
  const t = useTranslations("home");
  const { toast } = useToast();
  const addToCart = useShopStore((s) => s.addToCart);
  const openCartDrawer = useShopStore((s) => s.openCartDrawer);
  const isArabic = locale === "ar";

  const visiblePairs = pairs.slice(0, 3);
  if (visiblePairs.length === 0) {
    return null;
  }

  const handleAddBoth = (pair: BundleSpotlightPair) => {
    const primaryVariant = pickDefaultInStockVariant(pair.product);
    const partnerVariant = pickDefaultInStockVariant(pair.partner);

    const primaryImage = isPlaceholderImageEntry(pair.product.images.main)
      ? ""
      : resolveImageUrl(pair.product.images.main);
    const partnerImage = isPlaceholderImageEntry(pair.partner.images.main)
      ? ""
      : resolveImageUrl(pair.partner.images.main);

    addToCart({
      productId: pair.product.id,
      variantId: primaryVariant?.id ?? null,
      slug: pair.product.slug,
      nameEn: pair.product.name_en,
      nameAr: pair.product.name_ar,
      unitPriceKwd: getEffectiveUnitPrice(pair.product),
      imageUrl: primaryImage,
      size: primaryVariant?.size ?? null,
      colorName: primaryVariant?.color_name ?? null,
      maxStock: primaryVariant?.stock_qty ?? 50,
      bundleWith: pair.product.bundle_with,
      bundleDiscountPercent: pair.product.bundle_discount_percent,
    });

    addToCart({
      productId: pair.partner.id,
      variantId: partnerVariant?.id ?? null,
      slug: pair.partner.slug,
      nameEn: pair.partner.name_en,
      nameAr: pair.partner.name_ar,
      unitPriceKwd: getEffectiveUnitPrice(pair.partner),
      imageUrl: partnerImage,
      size: partnerVariant?.size ?? null,
      colorName: partnerVariant?.color_name ?? null,
      maxStock: partnerVariant?.stock_qty ?? 50,
      bundleWith: pair.partner.bundle_with,
      bundleDiscountPercent: pair.partner.bundle_discount_percent,
    });

    openCartDrawer();
    toast(
      t("bundleAddedBoth", {
        primary: isArabic ? pair.product.name_ar : pair.product.name_en,
        partner: isArabic ? pair.partner.name_ar : pair.partner.name_en,
      }),
    );
  };

  return (
    <section
      aria-labelledby="bundle-spotlight-heading"
      data-testid="bundle-spotlight"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="text-start">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso">
          <Sparkles className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
          <span>{t("bundleSpotlightTitle")}</span>
        </div>
        <h2
          id="bundle-spotlight-heading"
          className="mt-2 font-display text-2xl font-bold text-espresso sm:text-3xl"
        >
          {t("bundleSpotlightTitle")}
        </h2>
        <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
          {t("bundleSpotlightSubtitle")}
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-3">
        {visiblePairs.map((pair) => {
          const primaryName = isArabic ? pair.product.name_ar : pair.product.name_en;
          const partnerName = isArabic ? pair.partner.name_ar : pair.partner.name_en;
          const primaryPrice = getEffectiveUnitPrice(pair.product);
          const partnerPrice = getEffectiveUnitPrice(pair.partner);
          const combinedPrice = roundKwd(primaryPrice + partnerPrice);

          const { bundleDiscountKwd } = calculateBundleDiscount([
            {
              productId: pair.product.id,
              unitPriceKwd: primaryPrice,
              quantity: 1,
              bundleWith: pair.product.bundle_with,
              bundleDiscountPercent: pair.discountPercent,
            },
            {
              productId: pair.partner.id,
              unitPriceKwd: partnerPrice,
              quantity: 1,
              bundleWith: pair.partner.bundle_with,
              bundleDiscountPercent: pair.partner.bundle_discount_percent,
            },
          ]);

          const bundleFinalPrice = roundKwd(Math.max(0, combinedPrice - bundleDiscountKwd));

          return (
            <article
              key={`${pair.product.id}-${pair.partner.id}`}
              className="flex flex-col rounded-[24px] border border-espresso/10 bg-white p-5 shadow-paw-card"
            >
              {/* Paired Images */}
              <div className="relative grid grid-cols-2 gap-3">
                <Link
                  href={`/product/${pair.product.slug}`}
                  className="relative aspect-[4/5] overflow-hidden rounded-[18px] bg-peach/50"
                >
                  {isPlaceholderImageEntry(pair.product.images.main) ? (
                    <ProductPlaceholder category={pair.product.category} label={primaryName} />
                  ) : (
                    <CroppedImage
                      entry={pair.product.images.main}
                      alt={primaryName}
                      sizes="(max-width: 1024px) 44vw, 180px"
                    />
                  )}
                </Link>

                <Link
                  href={`/product/${pair.partner.slug}`}
                  className="relative aspect-[4/5] overflow-hidden rounded-[18px] bg-peach/50"
                >
                  {isPlaceholderImageEntry(pair.partner.images.main) ? (
                    <ProductPlaceholder category={pair.partner.category} label={partnerName} />
                  ) : (
                    <CroppedImage
                      entry={pair.partner.images.main}
                      alt={partnerName}
                      sizes="(max-width: 1024px) 44vw, 180px"
                    />
                  )}
                </Link>

                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 start-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-espresso/15 bg-cream text-espresso shadow-paw-soft rtl:translate-x-1/2"
                >
                  <Plus className="h-4 w-4" />
                </span>
              </div>

              {/* Savings & Titles */}
              <div className="mt-4 flex flex-1 flex-col text-start">
                <span className="inline-flex w-fit rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso">
                  {t("bundleComboSave", {
                    amount: formatKWD(bundleDiscountKwd, locale),
                    percent: pair.discountPercent,
                  })}
                </span>

                <h3 className="mt-2.5 font-display text-base font-bold leading-snug text-espresso">
                  <Link href={`/product/${pair.product.slug}`} className="hover:underline">
                    {primaryName}
                  </Link>{" "}
                  <span className="text-blush-deep">+</span>{" "}
                  <Link href={`/product/${pair.partner.slug}`} className="hover:underline">
                    {partnerName}
                  </Link>
                </h3>

                <div className="mt-auto pt-4">
                  <div className="mb-3 flex flex-wrap items-baseline gap-2" dir="ltr">
                    <span className="font-display text-xl font-bold text-espresso">
                      {formatKWD(bundleFinalPrice, locale)}
                    </span>
                    <span className="text-xs font-semibold text-chocolate-soft line-through">
                      {formatKWD(combinedPrice, locale)}
                    </span>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => handleAddBoth(pair)}
                    data-testid={`bundle-add-both-${pair.product.slug}`}
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>{t("bundleAddBoth")}</span>
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
