"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Heart, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import { localizeColorName } from "@/lib/format/colors";
import { resolveImageUrl } from "@/lib/images";
import { getCategoryVariantSchema } from "@/lib/variants";
import { useShopStore } from "@/store/shop";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { BottomSheet } from "@/components/ui/Overlay";
import { Price } from "@/components/ui/Price";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { RatingStars } from "@/components/ui/RatingStars";
import { Swatch } from "@/components/ui/Swatch";
import { useToast } from "@/components/ui/Toast";

export interface ProductCardProps {
  product: ProductWithVariants;
  locale: AppLocale | string;
  rating?: number;
  reviewCount?: number;
  priority?: boolean;
  className?: string;
}

export function ProductCard({
  product,
  locale,
  rating,
  reviewCount,
  priority = false,
  className,
}: ProductCardProps) {
  const t = useTranslations("product");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const addToCart = useShopStore((s) => s.addToCart);
  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);
  const activePet = useShopStore((s) => s.activePet);

  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const resolvedReviewCount = reviewCount ?? product.rating_summary?.review_count ?? 0;
  const resolvedRating = rating ?? product.rating_summary?.avg_rating ?? 0;

  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;
  const isWishlisted = wishlistIds.includes(product.id);
  const variants = product.product_variants ?? [];
  const defaultVariant = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
  const optionSchema = getCategoryVariantSchema(product.category);
  const isClothing = product.category === "clothing";

  const [selectedColor, setSelectedColor] = useState<string>(defaultVariant?.color_hex ?? "");
  const availableSizesForColor = variants.filter((v) =>
    selectedColor ? v.color_hex === selectedColor : true,
  );
  const singleOptionOnly =
    variants.length <= 1 ||
    (availableSizesForColor.length === 1 &&
      (availableSizesForColor[0]?.size === "One Size" ||
        availableSizesForColor[0]?.size === "Adjustable (One Size)"));
  const requiresExplicitSize =
    (isClothing || optionSchema.requiresExplicitSelection) &&
    !singleOptionOnly &&
    availableSizesForColor.length > 1;

  const [selectedSize, setSelectedSize] = useState<string>(() =>
    requiresExplicitSize ? "" : (defaultVariant?.size ?? ""),
  );

  const totalStock = variants.reduce((sum, v) => sum + v.stock_qty, 0);
  const hasLowStock =
    variants.length > 0 && totalStock > 0 && totalStock <= (defaultVariant?.low_stock_threshold ?? 3);
  const fitsActivePet = Boolean(
    activePet &&
      product.category === "clothing" &&
      product.pet_types.includes(activePet.species) &&
      (!activePet.recommendedSize ||
        variants.some((v) => v.size === activePet.recommendedSize && v.stock_qty > 0)),
  );

  const hasSale =
    typeof product.sale_price_kwd === "number" && product.sale_price_kwd < product.price_kwd;
  const percentSaved =
    hasSale && product.price_kwd > 0 && product.sale_price_kwd !== null
      ? Math.round(((product.price_kwd - product.sale_price_kwd) / product.price_kwd) * 100)
      : 0;

  const hasPlaceholder = isPlaceholderImageEntry(product.images.main);
  const primaryCardImage =
    !hasPlaceholder && product.images.front && !isPlaceholderImageEntry(product.images.front)
      ? product.images.front
      : product.images.main;
  const mainUrl = hasPlaceholder ? "" : resolveImageUrl(primaryCardImage);
  const lifestyleHover =
    !hasPlaceholder && product.images.lifestyle && product.images.lifestyle.length > 0
      ? product.images.lifestyle[0]
      : null;

  const uniqueColors = Array.from(
    new Map(variants.map((v) => [v.color_hex, v])).values(),
  ).slice(0, 5);

  const selectedColorVariant =
    availableSizesForColor[0] ??
    uniqueColors.find((v) => v.color_hex === selectedColor) ??
    defaultVariant ??
    variants[0] ??
    null;

  const chosenVariant: ProductVariantRow | null =
    availableSizesForColor.find((v) => v.size === selectedSize) ??
    (requiresExplicitSize
      ? null
      : (availableSizesForColor.find((v) => v.stock_qty > 0) ?? defaultVariant));
  const needsQuickAddSize = requiresExplicitSize && !chosenVariant;

  const handleConfirmQuickAdd = () => {
    const unitPrice =
      hasSale && product.sale_price_kwd !== null ? product.sale_price_kwd : product.price_kwd;

    addToCart({
      productId: product.id,
      variantId: chosenVariant?.id ?? null,
      slug: product.slug,
      nameEn: product.name_en,
      nameAr: product.name_ar,
      unitPriceKwd: unitPrice,
      imageUrl: mainUrl,
      size: chosenVariant?.size ?? null,
      colorName: chosenVariant?.color_name ?? null,
      maxStock: chosenVariant?.stock_qty ?? 50,
      bundleWith: product.bundle_with,
      bundleDiscountPercent: product.bundle_discount_percent,
    });
    setQuickAddOpen(false);
    toast(t("addedToCart", { name }));
  };

  const handleWishlist = () => {
    const added = toggleWishlist(product.id);
    toast(added ? t("addedToWishlist") : t("removedFromWishlist"), "info");
  };

  return (
    <>
      <article
        className={cn(
          "group flex flex-col overflow-hidden rounded-[24px] border border-chocolate/8 bg-white p-3 shadow-paw-card transition-transform duration-300 hover:-translate-y-1",
          className,
        )}
      >
        <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[18px] bg-peach/55">
          <Link
            href={`/product/${product.slug}`}
            className="block h-full w-full"
            aria-label={name}
          >
            {hasPlaceholder ? (
              <ProductPlaceholder category={product.category} label={name} />
            ) : (
              <>
                <CroppedImage
                  entry={primaryCardImage}
                  alt={name}
                  priority={priority}
                  fetchPriority={priority ? "high" : undefined}
                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 280px"
                  imgClassName="transition-transform duration-500 group-hover:scale-105"
                />
                {lifestyleHover && !isPlaceholderImageEntry(lifestyleHover) && (
                  <div
                    className={cn(
                      "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100",
                      isClothing &&
                        "[@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:opacity-100",
                    )}
                  >
                    <CroppedImage
                      entry={lifestyleHover}
                      alt={isArabic ? `${name} على الحيوان الأليف` : `${name} worn by pet`}
                      sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 280px"
                    />
                  </div>
                )}
              </>
            )}
          </Link>

          {/* Top badges */}
          <div className="pointer-events-none absolute top-3 start-3 flex flex-wrap gap-1.5">
            {hasSale && (
              <Badge variant="sale">
                {percentSaved > 0 ? `-${percentSaved}%` : t("sale")}
              </Badge>
            )}
            {product.is_new && <Badge variant="new">{t("new")}</Badge>}
            {!product.is_new && product.is_best_seller && (
              <Badge variant="bestseller">{t("bestSeller")}</Badge>
            )}
            {fitsActivePet && activePet && (
              <Badge variant="success">{t("fitsPet", { name: activePet.name })}</Badge>
            )}
            {hasLowStock && <Badge variant="low_stock">{t("lowStock")}</Badge>}
          </div>

          {/* Wishlist toggle: 44px touch target, solid white background, >= 4.5:1 contrast icon */}
          <button
            type="button"
            onClick={handleWishlist}
            aria-label={t("wishlistButtonAria", { name })}
            aria-pressed={isWishlisted}
            className="absolute top-3 end-3 flex h-11 w-11 items-center justify-center rounded-full border border-chocolate/15 bg-white text-chocolate shadow-paw-card transition-colors hover:bg-peach cursor-pointer"
          >
            <Heart
              strokeWidth={2.2}
              className={cn(
                "h-4.5 w-4.5",
                isWishlisted ? "fill-[#B52F4B] text-[#B52F4B]" : "text-chocolate",
              )}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-2.5 px-1.5 pt-3.5 pb-1">
          {(resolvedReviewCount >= 1 || uniqueColors.length > 0) && (
            <div className="flex items-center justify-between gap-2">
              {resolvedReviewCount >= 1 ? (
                <RatingStars
                  rating={resolvedRating}
                  count={resolvedReviewCount}
                  ariaLabel={t("ratingLabel", { rating: resolvedRating })}
                />
              ) : (
                <span />
              )}
              {uniqueColors.length > 0 && (
                <div className="flex items-center gap-1">
                  {uniqueColors.map((v) => {
                    const colorLabel = localizeColorName(v.color_name, locale);
                    return (
                      <Swatch
                        key={v.id}
                        colorHex={v.color_hex}
                        label={isArabic ? `اختيار اللون: ${colorLabel}` : `Select color: ${colorLabel}`}
                        size="sm"
                        selected={selectedColor === v.color_hex}
                        onClick={() => setSelectedColor(v.color_hex)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <Link
            href={`/product/${product.slug}`}
            className="line-clamp-2 font-display text-base font-semibold leading-snug text-chocolate transition-colors hover:text-blush-deep text-start"
          >
            {name}
          </Link>

          {variants.length > 1 && (
            <p className="text-xs text-chocolate-soft text-start">
              {isArabic
                ? `${getCategoryVariantSchema(product.category).optionLabelAr}:`
                : `${getCategoryVariantSchema(product.category).optionLabelEn}:`}{" "}
              <span className="font-semibold text-chocolate">
                {Array.from(
                  new Set(variants.filter((v) => v.stock_qty > 0).map((v) => v.size)),
                ).join(" · ") || t("outOfStock")}
              </span>
            </p>
          )}

          <div className="mt-auto flex flex-col gap-2.5 pt-2">
            <Price
              priceKwd={product.price_kwd}
              salePriceKwd={product.sale_price_kwd}
              locale={locale}
              className="w-full"
            />
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                if (variants.length <= 1) {
                  handleConfirmQuickAdd();
                } else {
                  if (requiresExplicitSize) {
                    setSelectedSize("");
                  }
                  setQuickAddOpen(true);
                }
              }}
              disabled={variants.length > 0 && totalStock === 0}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {variants.length > 0 && totalStock === 0 ? t("outOfStock") : t("quickAdd")}
              </span>
            </Button>
          </div>
        </div>
      </article>

      {/* Mini Quick-Add Variant Sheet */}
      <BottomSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        title={name}
        closeLabel={tCommon("close")}
      >
        <div className="space-y-5 text-start">
          <div className="flex items-center justify-between gap-4">
            <Price
              priceKwd={product.price_kwd}
              salePriceKwd={product.sale_price_kwd}
              locale={locale}
              size="lg"
            />
            {chosenVariant && chosenVariant.stock_qty > 0 && (
              <span className="text-xs font-semibold text-chocolate-soft">
                {chosenVariant.stock_qty <= chosenVariant.low_stock_threshold
                  ? t("onlyLeft", { count: chosenVariant.stock_qty })
                  : t("inStock")}
              </span>
            )}
          </div>

          {uniqueColors.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                {t("colorLabel")}:{" "}
                {selectedColorVariant ? localizeColorName(selectedColorVariant.color_name, locale) : ""}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                {uniqueColors.map((v) => {
                  const colorLabel = localizeColorName(v.color_name, locale);
                  return (
                    <Swatch
                      key={v.id}
                      colorHex={v.color_hex}
                      label={isArabic ? `اختيار اللون: ${colorLabel}` : `Select color: ${colorLabel}`}
                      selected={selectedColor === v.color_hex}
                      onClick={() => setSelectedColor(v.color_hex)}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {availableSizesForColor.length > 0 &&
            !(
              availableSizesForColor.length === 1 &&
              (availableSizesForColor[0]?.size === "One Size" ||
                availableSizesForColor[0]?.size === "Adjustable (One Size)")
            ) && (
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                {isArabic
                  ? getCategoryVariantSchema(product.category).optionLabelAr
                  : getCategoryVariantSchema(product.category).optionLabelEn}
              </p>
            )}
          {availableSizesForColor.length > 0 &&
            !(
              availableSizesForColor.length === 1 &&
              (availableSizesForColor[0]?.size === "One Size" ||
                availableSizesForColor[0]?.size === "Adjustable (One Size)")
            ) && (
              <div>
                <div className="flex flex-wrap gap-2">
                  {availableSizesForColor.map((v) => {
                    const isOut = v.stock_qty <= 0;
                    const active = chosenVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={isOut}
                        onClick={() => setSelectedSize(v.size)}
                        className={cn(
                          "rounded-full border px-4 py-2 text-xs font-bold transition-colors cursor-pointer",
                          active
                            ? "border-chocolate bg-chocolate text-cream"
                            : "border-chocolate/15 bg-peach/50 text-chocolate hover:bg-peach",
                          isOut && "cursor-not-allowed opacity-40 line-through",
                        )}
                      >
                        {v.size}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={needsQuickAddSize || !chosenVariant || chosenVariant.stock_qty <= 0}
            onClick={handleConfirmQuickAdd}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{needsQuickAddSize ? t("selectSizeCta") : t("addToCart")}</span>
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
