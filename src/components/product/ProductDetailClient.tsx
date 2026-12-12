"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  ShoppingBag,
  Sparkles,
  Truck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import { shouldShowDemoContent } from "@/lib/env";
import { formatKWD } from "@/lib/format/currency";
import { resolveImageUrl } from "@/lib/images";
import { roundKwd } from "@/lib/pricing";
import type { GarmentType, SizeGuideSpecies } from "@/lib/size-guide";
import { getCategoryVariantSchema } from "@/lib/variants";
import { buildProductWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type {
  PetType,
  ProductRatingSummary,
  ProductSize,
  ProductWithVariants,
  ReviewRow,
} from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Drawer } from "@/components/ui/Overlay";
import { Price } from "@/components/ui/Price";
import { ProductCard } from "@/components/ui/ProductCard";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { RatingStars } from "@/components/ui/RatingStars";
import { Swatch } from "@/components/ui/Swatch";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import {
  getAvailableShowcaseModes,
  getDefaultShowcaseMode,
  ProductShowcase,
  type ShowcaseViewMode,
} from "@/components/product/ProductShowcase";
import { SizeCalculator } from "@/components/product/SizeCalculator";
import { ProductReviewsSection } from "@/components/reviews/ProductReviewsSection";

interface ProductDetailClientProps {
  product: ProductWithVariants;
  bundlePartners: ProductWithVariants[];
  relatedProducts: ProductWithVariants[];
  reviews?: ReviewRow[];
  ratingSummary?: ProductRatingSummary | null;
  matchedPet?: { name: string; recommendedSize: ProductSize; species: PetType } | null;
  isSignedIn?: boolean;
  locale: AppLocale | string;
}

export function ProductDetailClient({
  product,
  bundlePartners,
  relatedProducts,
  reviews = [],
  ratingSummary = null,
  matchedPet = null,
  isSignedIn = false,
  locale,
}: ProductDetailClientProps) {
  const t = useTranslations("pdp");
  const tProduct = useTranslations("product");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const tFooter = useTranslations("footer");
  const { toast } = useToast();

  const addToCart = useShopStore((s) => s.addToCart);
  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);
  const setPdpStickyBarVisible = useShopStore((s) => s.setPdpStickyBarVisible);

  const isArabic = locale === "ar";
  const isRtl = isArabic;
  const name = isArabic ? product.name_ar : product.name_en;
  const description = isArabic ? product.description_ar : product.description_en;

  const availableModes = useMemo(() => getAvailableShowcaseModes(product), [product]);
  const [mode, setMode] = useState<ShowcaseViewMode>(() => getDefaultShowcaseMode(product));

  const variants = useMemo(
    () => product.product_variants ?? [],
    [product.product_variants],
  );
  const defaultVariant = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
  const optionSchema = getCategoryVariantSchema(product.category);
  const isClothing = product.category === "clothing";
  const initialPreselectedSize = isClothing
    ? matchedPet &&
      variants.some((v) => v.size === matchedPet.recommendedSize && v.stock_qty > 0)
      ? matchedPet.recommendedSize
      : ""
    : (defaultVariant?.size ?? "");

  const [selectedColor, setSelectedColor] = useState<string>(defaultVariant?.color_hex ?? "");
  const [selectedSize, setSelectedSize] = useState<string>(initialPreselectedSize);
  const [quantity, setQuantity] = useState<number>(1);
  const [sizeDrawerOpen, setSizeDrawerOpen] = useState(false);
  const [openAccordion, setOpenAccordion] = useState<"desc" | "care" | "delivery">("desc");
  const [stickyBarActive, setStickyBarActive] = useState(false);
  const sizeChipsRef = useRef<HTMLDivElement>(null);
  const mainCtaRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = mainCtaRowRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const updateFromRect = (isIntersecting: boolean, top: number) => {
      const isMobile = window.innerWidth < 1024;
      const shouldShow = isMobile && !isIntersecting && top < 0;
      setStickyBarActive(shouldShow);
      setPdpStickyBarVisible(shouldShow);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          updateFromRect(entry.isIntersecting, entry.boundingClientRect.top);
        }
      },
      { threshold: 0 },
    );
    observer.observe(node);

    const onResize = () => {
      const rect = node.getBoundingClientRect();
      const visible = rect.bottom > 0 && rect.top < window.innerHeight;
      updateFromRect(visible, rect.top);
    };
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      setPdpStickyBarVisible(false);
    };
  }, [setPdpStickyBarVisible]);

  const uniqueColors = useMemo(
    () => Array.from(new Map(variants.map((v) => [v.color_hex, v])).values()),
    [variants],
  );

  const variantsForColor = useMemo(
    () => variants.filter((v) => (selectedColor ? v.color_hex === selectedColor : true)),
    [variants, selectedColor],
  );

  const singleOptionOnly =
    variants.length <= 1 ||
    (variantsForColor.length === 1 &&
      (variantsForColor[0]?.size === "One Size" ||
        variantsForColor[0]?.size === "Adjustable (One Size)"));
  const requiresExplicitSize = isClothing && !singleOptionOnly && variantsForColor.length > 1;

  const selectedVariant =
    variantsForColor.find((v) => v.size === selectedSize) ??
    (requiresExplicitSize ? null : (variantsForColor.find((v) => v.stock_qty > 0) ?? defaultVariant));

  const needsSizeSelection = requiresExplicitSize && !selectedVariant;
  const maxStock = selectedVariant ? Math.max(1, selectedVariant.stock_qty) : 10;
  const isOutOfStock = selectedVariant
    ? selectedVariant.stock_qty <= 0
    : variantsForColor.length > 0 && variantsForColor.every((v) => v.stock_qty <= 0);
  const isLowStock =
    selectedVariant !== null &&
    selectedVariant.stock_qty > 0 &&
    selectedVariant.stock_qty <= selectedVariant.low_stock_threshold;

  const hasSale =
    typeof product.sale_price_kwd === "number" && product.sale_price_kwd < product.price_kwd;
  const activeUnitPrice =
    hasSale && product.sale_price_kwd !== null ? product.sale_price_kwd : product.price_kwd;
  const percentSaved =
    hasSale && product.price_kwd > 0 && product.sale_price_kwd !== null
      ? Math.round(((product.price_kwd - product.sale_price_kwd) / product.price_kwd) * 100)
      : 0;

  const isWishlisted = wishlistIds.includes(product.id);
  const isDemo = product.tags.includes("demo");

  const showSizeGuide =
    product.category === "clothing" &&
    (product.pet_types.includes("dog") || product.pet_types.includes("cat"));

  const allowedSizeSpecies: SizeGuideSpecies[] = product.pet_types.filter(
    (pt): pt is SizeGuideSpecies => pt === "dog" || pt === "cat",
  );
  const garmentType: GarmentType = product.tags.includes("plush")
    ? "plush_coat"
    : product.tags.includes("knitwear")
      ? "knitwear"
      : "standard";

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const productUrl = `${siteUrl}/${locale}/product/${product.slug}`;
  const whatsappOrderUrl = buildProductWhatsAppUrl(locale, {
    productName: name,
    size: selectedVariant?.size ?? null,
    colorName: selectedVariant?.color_name ?? null,
    quantity,
    unitPriceKwd: activeUnitPrice,
    productUrl,
  });

  const handleAddToCart = () => {
    if (needsSizeSelection) {
      sizeChipsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      const firstChip = sizeChipsRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])");
      firstChip?.focus();
      return;
    }
    if (!selectedVariant && variants.length > 0) return;

    addToCart(
      {
        productId: product.id,
        variantId: selectedVariant?.id ?? null,
        slug: product.slug,
        nameEn: product.name_en,
        nameAr: product.name_ar,
        unitPriceKwd: activeUnitPrice,
        imageUrl: isPlaceholderImageEntry(product.images.main)
          ? ""
          : resolveImageUrl(product.images.main),
        size: selectedVariant?.size ?? null,
        colorName: selectedVariant?.color_name ?? null,
        maxStock: selectedVariant?.stock_qty ?? 50,
        bundleWith: product.bundle_with,
        bundleDiscountPercent: product.bundle_discount_percent,
      },
      quantity,
    );
    toast(tProduct("addedToCart", { name }));
  };

  const handleSelectRecommendedSize = (size: ProductSize) => {
    setSelectedSize(size);
    setSizeDrawerOpen(false);
    toast(t("sizeAppliedToast", { size }));
  };

  const modeOptions = availableModes.map((m) => ({
    id: m,
    label:
      m === "flat_lay"
        ? t("modeFlatLay")
        : m === "lifestyle"
          ? t("modeLifestyle")
          : t("modeInteractive"),
  }));

  const freeThreshold = formatKWD(STORE_CONFIG.freeDeliveryThresholdKwd, locale);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-chocolate-soft">
        <Link href="/" className="hover:text-chocolate">
          {tNav("home")}
        </Link>
        <span>/</span>
        <Link href={`/shop/${product.category}`} className="hover:text-chocolate">
          {tNav(`categories.${product.category}`)}
        </Link>
        <span>/</span>
        <span className="font-semibold text-chocolate">{name}</span>
      </nav>

      {/* Main 2-Column Split */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Start side: Sticky Showcase */}
        <div className="space-y-4 lg:sticky lg:top-24 lg:col-span-6">
          {modeOptions.length > 1 && (
            <div className="flex justify-center sm:justify-start">
              <SegmentedControl
                value={mode}
                onChange={(val) => setMode(val as ShowcaseViewMode)}
                options={modeOptions}
                ariaLabel={t("viewModeLabel")}
              />
            </div>
          )}

          <ProductShowcase product={product} mode={mode} locale={locale} />
        </div>

        {/* End side: Details & Actions */}
        <div className="space-y-6 text-start lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            {shouldShowDemoContent() && isDemo && (
              <Badge variant="neutral">{tCommon("demoBadge")}</Badge>
            )}
            {matchedPet && (
              <Badge variant="success">{tProduct("fitsPet", { name: matchedPet.name })}</Badge>
            )}
            {hasSale && (
              <Badge variant="sale">
                {percentSaved > 0 ? `-${percentSaved}%` : tProduct("sale")}
              </Badge>
            )}
            {product.is_new && <Badge variant="new">{tProduct("new")}</Badge>}
            {product.is_best_seller && <Badge variant="bestseller">{tProduct("bestSeller")}</Badge>}
            {isLowStock && (
              <Badge variant="low_stock">
                {tProduct("onlyLeft", { count: selectedVariant!.stock_qty })}
              </Badge>
            )}
          </div>

          <div>
            <h1 className="font-display text-3xl font-bold leading-tight text-chocolate sm:text-4xl">
              {name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {ratingSummary && ratingSummary.review_count >= 1 ? (
                <a href="#reviews" className="hover:opacity-85">
                  <RatingStars
                    rating={ratingSummary.avg_rating}
                    count={ratingSummary.review_count}
                    ariaLabel={tProduct("ratingLabel", { rating: ratingSummary.avg_rating })}
                  />
                </a>
              ) : (
                <a
                  href="#reviews"
                  className="text-xs font-bold text-blush-deep underline-offset-2 hover:underline"
                >
                  {t("beFirstReview")}
                </a>
              )}
              <span className="text-xs font-medium text-chocolate-soft">
                SKU: {selectedVariant?.sku ?? product.sku}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Price
              priceKwd={product.price_kwd}
              salePriceKwd={product.sale_price_kwd}
              locale={locale}
              size="lg"
            />
            {hasSale && percentSaved > 0 && (
              <span className="rounded-full bg-peach px-3 py-1 text-xs font-bold text-blush-deep">
                {t("savePercent", { percent: percentSaved })}
              </span>
            )}
          </div>

          {/* Color Swatches */}
          {uniqueColors.length > 0 && (
            <div>
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                {tProduct("colorLabel")}:{" "}
                <span className="text-chocolate">{selectedVariant?.color_name ?? ""}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                {uniqueColors.map((v) => (
                  <Swatch
                    key={v.id}
                    colorHex={v.color_hex}
                    label={v.color_name}
                    selected={selectedColor === v.color_hex}
                    onClick={() => setSelectedColor(v.color_hex)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Option Chips + Size Guide Link (hidden when product has only 1 variant) */}
          {!singleOptionOnly && variantsForColor.length > 0 ? (
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                  {isArabic ? optionSchema.optionLabelAr : optionSchema.optionLabelEn}:{" "}
                  <span className="text-chocolate">
                    {selectedVariant?.size ?? (needsSizeSelection ? t("chooseSizeHint") : "")}
                  </span>
                </p>

                {showSizeGuide && (
                  <button
                    type="button"
                    onClick={() => setSizeDrawerOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blush-deep hover:underline cursor-pointer"
                  >
                    <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("openSizeGuide")}</span>
                  </button>
                )}
              </div>

              <div ref={sizeChipsRef} className="flex flex-wrap gap-2.5">
                {variantsForColor.map((v) => {
                  const out = v.stock_qty <= 0;
                  const active = selectedVariant?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={out}
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedSize(v.size);
                        setQuantity(1);
                      }}
                      className={cn(
                        "min-w-[54px] rounded-full border px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer",
                        active
                          ? "border-chocolate bg-chocolate text-cream shadow-paw-soft"
                          : "border-chocolate/15 bg-white text-chocolate hover:bg-peach",
                        out && "cursor-not-allowed opacity-45 line-through",
                      )}
                    >
                      {v.size}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            showSizeGuide && (
              <div>
                <button
                  type="button"
                  onClick={() => setSizeDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blush-deep hover:underline cursor-pointer"
                >
                  <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("openSizeGuide")}</span>
                </button>
              </div>
            )
          )}

          {/* Quantity + Add to Cart + Wishlist + WhatsApp */}
          <div className="space-y-3 pt-2">
            <div ref={mainCtaRowRef} className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center rounded-full border border-chocolate/15 bg-white p-1 shadow-paw-soft">
                <button
                  type="button"
                  aria-label={t("decreaseQty")}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-chocolate hover:bg-peach cursor-pointer"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[36px] text-center text-sm font-bold text-chocolate">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label={t("increaseQty")}
                  onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-chocolate hover:bg-peach cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <Button
                variant="primary"
                size="lg"
                disabled={isOutOfStock}
                aria-disabled={isOutOfStock || needsSizeSelection}
                onClick={handleAddToCart}
                className={cn(
                  "flex-1 min-w-[200px]",
                  needsSizeSelection && !isOutOfStock && "opacity-60 hover:bg-chocolate active:scale-100",
                )}
              >
                <ShoppingBag className="h-4.5 w-4.5" aria-hidden="true" />
                <span>
                  {isOutOfStock
                    ? tProduct("outOfStock")
                    : needsSizeSelection
                      ? tProduct("selectSizeCta")
                      : tProduct("addToCart")}
                </span>
              </Button>

              <Button
                variant="icon"
                size="lg"
                aria-label={tProduct("wishlistButtonAria", { name })}
                onClick={() => {
                  const added = toggleWishlist(product.id);
                  toast(
                    added ? tProduct("addedToWishlist") : tProduct("removedFromWishlist"),
                    "info",
                  );
                }}
              >
                <Heart
                  className={cn(
                    "h-5 w-5",
                    isWishlisted ? "fill-blush-deep text-blush-deep" : "text-chocolate",
                  )}
                  aria-hidden="true"
                />
              </Button>
            </div>

            <a
              href={whatsappOrderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 text-sm font-bold text-[#0F2A1A] shadow-paw-soft transition-transform hover:scale-[1.01]"
            >
              <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />
              <span>{t("orderWhatsApp")}</span>
            </a>

            {/* Delivery ETA, Return Policy Line & Payment Logos directly under Add to Cart */}
            <div
              data-testid="pdp-trust-summary"
              className="space-y-2.5 rounded-[18px] border border-chocolate/10 bg-peach/55 px-4 py-3 text-xs text-chocolate"
            >
              <div className="flex items-center gap-2.5 font-semibold">
                <Truck className="h-4 w-4 shrink-0 text-blush-deep" aria-hidden="true" />
                <span>{t("deliveryEstimate", { amount: freeThreshold })}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <RotateCcw className="h-4 w-4 shrink-0 text-blush-deep" aria-hidden="true" />
                <span>
                  {t("returnPolicyLine")}{" "}
                  <Link href="/returns" className="font-bold text-blush-deep underline-offset-2 hover:underline">
                    {tFooter("returnsLink")}
                  </Link>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5" aria-label={tFooter("paymentsTitle")}>
                {[
                  tFooter("paymentKnet"),
                  tFooter("paymentApplePay"),
                  tFooter("paymentVisa"),
                  tFooter("paymentMastercard"),
                  tFooter("paymentCod"),
                ].map((method) => (
                  <span
                    key={method}
                    className="rounded-[8px] border border-chocolate/12 bg-white px-2 py-0.5 text-[11px] font-bold text-chocolate"
                  >
                    {method}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Accordion */}
          <div className="divide-y divide-chocolate/10 rounded-[22px] border border-chocolate/10 bg-white px-5 shadow-paw-soft">
            {[
              { id: "desc" as const, title: t("accordionDesc"), body: description },
              { id: "care" as const, title: t("accordionCare"), body: t("accordionCareBody") },
              {
                id: "delivery" as const,
                title: t("accordionDelivery"),
                body: t("accordionDeliveryBody", { amount: freeThreshold }),
              },
            ].map((section) => {
              const open = openAccordion === section.id;
              return (
                <div key={section.id} className="py-4">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenAccordion(section.id)}
                    className="flex w-full items-center justify-between gap-3 font-display text-base font-bold text-chocolate cursor-pointer"
                  >
                    <span>{section.title}</span>
                    <ChevronDown
                      className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                  {open && (
                    <p className="mt-2.5 text-sm leading-relaxed text-chocolate-soft">
                      {section.body}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Complete the Look Bundle */}
          {bundlePartners.length > 0 && (
            <div className="rounded-[24px] border border-blush/50 bg-peach/50 p-5 shadow-paw-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
                  <Sparkles className="h-4.5 w-4.5 text-blush-deep" aria-hidden="true" />
                  <span>{t("completeLookTitle")}</span>
                </h2>
                <Badge variant="bestseller">
                  {t("bundleBadge", { percent: product.bundle_discount_percent })}
                </Badge>
              </div>

              <div className="mt-4 space-y-3">
                {bundlePartners.map((partner) => {
                  const pName = isArabic ? partner.name_ar : partner.name_en;
                  const pPlaceholder = isPlaceholderImageEntry(partner.images.main);
                  const pVariant =
                    partner.product_variants.find((v) => v.stock_qty > 0) ??
                    partner.product_variants[0] ??
                    null;
                  const pPrice = partner.sale_price_kwd ?? partner.price_kwd;
                  const discountPct = product.bundle_discount_percent || 15;
                  const combinedOriginal = roundKwd(activeUnitPrice + pPrice);
                  const combinedSavings = roundKwd((combinedOriginal * discountPct) / 100);
                  const combinedBundlePrice = roundKwd(combinedOriginal - combinedSavings);

                  const handleAddBoth = () => {
                    if (needsSizeSelection) {
                      toast(t("selectSizeForBundle"), "info");
                      sizeChipsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                      const firstChip =
                        sizeChipsRef.current?.querySelector<HTMLButtonElement>(
                          "button:not([disabled])",
                        );
                      firstChip?.focus();
                      return;
                    }
                    if ((!selectedVariant && variants.length > 0) || isOutOfStock) return;

                    addToCart(
                      {
                        productId: product.id,
                        variantId: selectedVariant?.id ?? null,
                        slug: product.slug,
                        nameEn: product.name_en,
                        nameAr: product.name_ar,
                        unitPriceKwd: activeUnitPrice,
                        imageUrl: isPlaceholderImageEntry(product.images.main)
                          ? ""
                          : resolveImageUrl(product.images.main),
                        size: selectedVariant?.size ?? null,
                        colorName: selectedVariant?.color_name ?? null,
                        maxStock: selectedVariant?.stock_qty ?? 50,
                        bundleWith: product.bundle_with,
                        bundleDiscountPercent: product.bundle_discount_percent,
                      },
                      quantity,
                    );

                    addToCart({
                      productId: partner.id,
                      variantId: pVariant?.id ?? null,
                      slug: partner.slug,
                      nameEn: partner.name_en,
                      nameAr: partner.name_ar,
                      unitPriceKwd: pPrice,
                      imageUrl: pPlaceholder ? "" : resolveImageUrl(partner.images.main),
                      size: pVariant?.size ?? null,
                      colorName: pVariant?.color_name ?? null,
                      maxStock: pVariant?.stock_qty ?? 50,
                      bundleWith: partner.bundle_with,
                      bundleDiscountPercent: partner.bundle_discount_percent,
                    });

                    toast(t("addedBothToast"));
                  };

                  return (
                    <div
                      key={partner.id}
                      className="space-y-3 rounded-[18px] bg-white p-3.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <Link
                          href={`/product/${partner.slug}`}
                          className="flex items-center gap-3 min-w-0"
                        >
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[12px] bg-peach">
                            {pPlaceholder ? (
                              <ProductPlaceholder category={partner.category} compact />
                            ) : (
                              <CroppedImage entry={partner.images.main} alt={pName} sizes="56px" />
                            )}
                          </div>
                          <div className="min-w-0 text-start">
                            <p className="truncate font-display text-sm font-bold text-chocolate">
                              {pName}
                            </p>
                            <Price priceKwd={pPrice} locale={locale} size="sm" />
                          </div>
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-chocolate/8 pt-2.5">
                        <div className="text-start">
                          <p className="text-[11px] font-semibold text-chocolate-soft">
                            {t("bundleCombinedLabel")}
                          </p>
                          <Price
                            priceKwd={combinedOriginal}
                            salePriceKwd={combinedBundlePrice}
                            locale={locale}
                            size="md"
                          />
                        </div>

                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isOutOfStock}
                          onClick={handleAddBoth}
                        >
                          <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("addBothCta")}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display text-2xl font-bold text-chocolate text-start">
            {t("relatedTitle")}
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.map((rel) => (
              <ProductCard key={rel.id} product={rel} locale={locale} />
            ))}
          </div>
        </section>
      )}

      <div id="reviews">
        <ProductReviewsSection
          productId={product.id}
          initialReviews={reviews}
          isSignedIn={isSignedIn}
        />
      </div>

      {/* Smart Size Guide Drawer */}
      {showSizeGuide && (
        <Drawer
          open={sizeDrawerOpen}
          onClose={() => setSizeDrawerOpen(false)}
          title={t("openSizeGuide")}
          closeLabel={tCommon("close")}
          side="end"
          isRtl={isRtl}
        >
          <SizeCalculator
            locale={locale}
            initialSpecies={allowedSizeSpecies[0] ?? "dog"}
            allowedSpecies={allowedSizeSpecies.length > 0 ? allowedSizeSpecies : ["dog", "cat"]}
            garmentType={garmentType}
            productSizeChart={product.size_chart}
            onSelectSize={handleSelectRecommendedSize}
          />
        </Drawer>
      )}

      {/* Mobile Sticky Bottom Add-to-Cart Bar (visible after main button scrolls out) */}
      {stickyBarActive && (
        <div
          data-testid="pdp-sticky-bar"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)" }}
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2.5 border-t border-chocolate/12 bg-white/95 px-3 pt-2.5 shadow-paw-elevated backdrop-blur-md lg:hidden"
        >
          <div className="flex min-w-0 shrink-0 flex-col text-start">
            <Price
              priceKwd={product.price_kwd}
              salePriceKwd={product.sale_price_kwd}
              locale={locale}
              size="sm"
            />
            <span className="truncate text-[11px] font-bold text-chocolate-soft">
              {selectedVariant?.size ?? t("chooseSizeHint")}
            </span>
          </div>

          <Button
            variant="primary"
            size="md"
            disabled={isOutOfStock}
            aria-disabled={isOutOfStock || needsSizeSelection}
            onClick={handleAddToCart}
            className={cn(
              "min-w-0 flex-1",
              needsSizeSelection && !isOutOfStock && "opacity-70 hover:bg-chocolate active:scale-100",
            )}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isOutOfStock
                ? tProduct("outOfStock")
                : needsSizeSelection
                  ? tProduct("selectSizeCta")
                  : tProduct("addToCart")}
            </span>
          </Button>

          <a
            href={whatsappOrderUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("orderWhatsApp")}
            data-testid="pdp-sticky-whatsapp"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-[#0F2A1A] shadow-paw-soft transition-transform hover:scale-105"
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
          </a>
        </div>
      )}
    </main>
  );
}
