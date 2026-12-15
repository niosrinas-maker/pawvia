"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, ShoppingBag, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { localizeColorName } from "@/lib/format/colors";
import { resolveImageUrl } from "@/lib/images";
import type { FeaturedCollectionData } from "@/lib/supabase/collections";
import { getRenderTier } from "@/lib/three/render-tier";
import { getCategoryVariantSchema } from "@/lib/variants";
import { useShopStore } from "@/store/shop";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { Price } from "@/components/ui/Price";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { Swatch } from "@/components/ui/Swatch";
import { useToast } from "@/components/ui/Toast";

const LazyPortalZoomFramerDriver = dynamic(
  () => import("@/components/home/PortalZoomFramerDriver"),
  { ssr: false },
);

const emptySubscribe = () => () => {};

type PortalEnvKey = "static" | "css-timeline" | "framer-fallback";

function readPortalEnvKey(): PortalEnvKey {
  if (typeof window === "undefined") {
    return "css-timeline";
  }
  const tier = getRenderTier();
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  const lowEnd =
    (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2) ||
    Boolean(nav.connection?.saveData);
  if (tier === "static" || lowEnd) {
    return "static";
  }
  const supportsCssTimeline =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("animation-timeline", "view()");

  return supportsCssTimeline ? "css-timeline" : "framer-fallback";
}

function usePortalEnvMode(): { staticFallback: boolean; supportsCssTimeline: boolean } {
  const modeKey = useSyncExternalStore(
    emptySubscribe,
    () => readPortalEnvKey(),
    () => "css-timeline" as PortalEnvKey,
  );
  return {
    staticFallback: modeKey === "static",
    supportsCssTimeline: modeKey === "css-timeline",
  };
}

interface PortalZoomSectionProps {
  collection: FeaturedCollectionData;
  products: ProductWithVariants[];
  locale: AppLocale | string;
}

export function PortalZoomSection({
  collection,
  products,
  locale,
}: PortalZoomSectionProps) {
  const t = useTranslations("portalZoom");
  const tProduct = useTranslations("product");
  const { toast } = useToast();

  const addToCart = useShopStore((s) => s.addToCart);
  const openCartDrawer = useShopStore((s) => s.openCartDrawer);
  const setPortalInView = useShopStore((s) => s.setPortalInView);

  const trackRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const { staticFallback, supportsCssTimeline } = usePortalEnvMode();
  const isArabic = locale === "ar";
  const railProducts = useMemo(() => products.slice(0, 4), [products]);

  const [quickProduct, setQuickProduct] = useState<ProductWithVariants | null>(null);
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");

  // Pause hero WebGL frameloop while portal section is visible in viewport
  useEffect(() => {
    const node = trackRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setPortalInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      setPortalInView(false);
    };
  }, [setPortalInView]);

  const openQuickAdd = (product: ProductWithVariants) => {
    const variants = product.product_variants ?? [];
    const def = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
    const isClothing = product.category === "clothing";
    const schema = getCategoryVariantSchema(product.category);
    const firstColorHex = def?.color_hex ?? "";
    const colorVariants = variants.filter((v) =>
      firstColorHex ? v.color_hex === firstColorHex : true,
    );
    const singleOption =
      variants.length <= 1 ||
      (colorVariants.length === 1 &&
        (colorVariants[0]?.size === "One Size" ||
          colorVariants[0]?.size === "Adjustable (One Size)"));
    const requiresExplicit =
      (isClothing || schema.requiresExplicitSelection) &&
      !singleOption &&
      colorVariants.length > 1;

    setQuickProduct(product);
    setSelectedColor(firstColorHex);
    setSelectedSize(requiresExplicit ? "" : (def?.size ?? ""));
  };

  const quickVariants = useMemo(() => quickProduct?.product_variants ?? [], [quickProduct]);
  const quickColors = useMemo(
    () => Array.from(new Map(quickVariants.map((v) => [v.color_hex, v])).values()),
    [quickVariants],
  );
  const quickVariantsForColor = useMemo(
    () =>
      quickVariants.filter((v) => (selectedColor ? v.color_hex === selectedColor : true)),
    [quickVariants, selectedColor],
  );
  const quickColorVariant =
    quickVariantsForColor[0] ?? quickColors[0] ?? quickVariants[0] ?? null;
  const quickSchema = quickProduct
    ? getCategoryVariantSchema(quickProduct.category)
    : null;
  const quickSingleOption =
    quickVariants.length <= 1 ||
    (quickVariantsForColor.length === 1 &&
      (quickVariantsForColor[0]?.size === "One Size" ||
        quickVariantsForColor[0]?.size === "Adjustable (One Size)"));
  const quickRequiresSize =
    Boolean(quickProduct?.category === "clothing" || quickSchema?.requiresExplicitSelection) &&
    !quickSingleOption &&
    quickVariantsForColor.length > 1;

  const chosenVariant: ProductVariantRow | null =
    quickVariantsForColor.find((v) => v.size === selectedSize) ??
    (quickRequiresSize
      ? null
      : (quickVariantsForColor.find((v) => v.stock_qty > 0) ?? quickVariants[0] ?? null));

  const handleConfirmQuickAdd = () => {
    if (!quickProduct) return;
    if (quickRequiresSize && !chosenVariant) return;
    if (chosenVariant && chosenVariant.stock_qty <= 0) return;

    const unitPrice = quickProduct.sale_price_kwd ?? quickProduct.price_kwd;
    const prodName = isArabic ? quickProduct.name_ar : quickProduct.name_en;
    const rawImg =
      quickProduct.images.front && !isPlaceholderImageEntry(quickProduct.images.front)
        ? quickProduct.images.front
        : quickProduct.images.main;
    const imgUrl = isPlaceholderImageEntry(rawImg) ? "" : resolveImageUrl(rawImg);

    addToCart({
      productId: quickProduct.id,
      variantId: chosenVariant?.id ?? null,
      slug: quickProduct.slug,
      nameEn: quickProduct.name_en,
      nameAr: quickProduct.name_ar,
      unitPriceKwd: unitPrice,
      imageUrl: imgUrl,
      size: chosenVariant?.size ?? null,
      colorName: chosenVariant?.color_name ?? null,
      maxStock: chosenVariant?.stock_qty ?? 10,
      bundleWith: quickProduct.bundle_with,
      bundleDiscountPercent: quickProduct.bundle_discount_percent,
    });

    toast(tProduct("addedToCart", { name: prodName }));
    setQuickProduct(null);
    openCartDrawer();
  };

  const title = isArabic ? collection.titleAr : collection.titleEn;
  const subtitle = isArabic ? collection.subtitleAr : collection.subtitleEn;
  const eyebrow = isArabic ? collection.eyebrowAr : collection.eyebrowEn;
  const ctaLabel = isArabic ? collection.ctaLabelAr : collection.ctaLabelEn;

  const useCssTimeline = !staticFallback && supportsCssTimeline;
  const useJsDriver = !staticFallback && !supportsCssTimeline;

  return (
    <section
      ref={trackRef}
      data-testid="portal-zoom-section"
      data-portal-mode={staticFallback ? "static" : useCssTimeline ? "css-timeline" : "framer-fallback"}
      className={cn(
        "portal-zoom-track relative mt-6 overflow-x-clip bg-cream sm:mt-8",
        useCssTimeline && "portal-zoom-track--css",
        staticFallback ? "py-10 sm:py-14" : "h-[160svh] md:h-[220svh]",
      )}
    >
      {useJsDriver && (
        <LazyPortalZoomFramerDriver trackRef={trackRef} stageRef={stageRef} />
      )}

      <div
        className={cn(
          "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8",
          staticFallback
            ? ""
            : "sticky top-[68px] flex h-[calc(100svh-68px)] items-center py-3 sm:py-6",
        )}
      >
        <div
          ref={stageRef}
          data-portal-variant="scale-fade"
          className={cn(
            "portal-zoom-frame relative w-full overflow-hidden rounded-[24px] bg-espresso text-cream shadow-paw-elevated",
            staticFallback ? "min-h-[460px] sm:min-h-[520px]" : "h-full max-h-[680px]",
          )}
          style={
            staticFallback
              ? ({ "--portal-progress": "1" } as React.CSSProperties)
              : undefined
          }
        >
          {/* Portal Hero Backdrop Image (below fold: lazy + responsive sizes) */}
          <Image
            src={collection.heroImageUrl}
            alt={title}
            fill
            loading="lazy"
            sizes="(max-width: 768px) 100vw, 1280px"
            className="portal-zoom-image object-cover object-center opacity-85"
          />

          {/* Contrast Scrim for WCAG AA Readability */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-espresso/95 via-espresso/75 to-espresso/30 lg:bg-gradient-to-r rtl:lg:bg-gradient-to-l"
          />

          {/* Content & Shoppable Product Rail */}
          <div className="portal-zoom-overlay-copy relative z-10 flex h-full flex-col justify-between gap-3 p-4 sm:gap-4 sm:p-8 lg:grid lg:grid-cols-12 lg:items-end lg:gap-8 lg:p-10">
            {/* Editorial Headline & Primary CTA */}
            <div className="space-y-3 text-start lg:col-span-5 lg:self-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-cream/95 px-3 py-1 text-xs font-bold text-espresso shadow-paw-soft">
                <Sparkles className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
                <span>{eyebrow}</span>
              </span>

              <h2 className="font-display text-2xl font-bold leading-tight text-cream sm:text-4xl lg:text-5xl">
                {title}
              </h2>

              <p className="max-w-md text-xs leading-relaxed text-cream/90 sm:text-base">
                {subtitle}
              </p>

              <div className="pt-1 sm:pt-2">
                <Link
                  href={collection.ctaHref}
                  data-testid="portal-zoom-cta"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-rose px-6 py-2.5 text-sm font-bold text-espresso shadow-paw-card transition-colors hover:bg-peach"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Shoppable Winter Edit Rail (horizontal snap rail on <640px mobile so headline + CTA stay unclipped) */}
            <div className="lg:col-span-7">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-cream/85 text-start">
                {t("railLabel")}
              </p>
              <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory sm:grid sm:grid-cols-4 sm:gap-3 sm:overflow-visible sm:pb-0">
                {railProducts.map((product) => {
                  const prodName = isArabic ? product.name_ar : product.name_en;
                  const imgEntry =
                    product.images.front && !isPlaceholderImageEntry(product.images.front)
                      ? product.images.front
                      : product.images.main;
                  const hasPlaceholder = isPlaceholderImageEntry(imgEntry);
                  const imgUrl = hasPlaceholder ? "" : resolveImageUrl(imgEntry);
                  const prodVariants = product.product_variants ?? [];
                  const outOfStock =
                    prodVariants.length > 0 && prodVariants.every((v) => v.stock_qty <= 0);

                  return (
                    <div
                      key={product.id}
                      data-testid="portal-rail-card"
                      className="flex w-[158px] shrink-0 snap-start flex-col justify-between rounded-[18px] bg-cream p-2.5 text-espresso shadow-paw-card sm:w-auto"
                    >
                      <Link
                        href={`/product/${product.slug}`}
                        className="group block text-start"
                      >
                        <div className="relative aspect-[5/3] w-full overflow-hidden rounded-[12px] bg-peach/60 sm:aspect-[4/3]">
                          {imgUrl ? (
                            <Image
                              src={imgUrl}
                              alt={prodName}
                              fill
                              loading="lazy"
                              sizes="(max-width: 640px) 44vw, 180px"
                              className="object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <ProductPlaceholder
                              category={product.category}
                              label={prodName}
                              className="h-full w-full"
                            />
                          )}
                        </div>
                        <p className="mt-2 line-clamp-1 font-display text-xs font-bold text-espresso sm:text-sm">
                          {prodName}
                        </p>
                      </Link>

                      <div className="mt-1.5 space-y-2 text-start">
                        <Price
                          priceKwd={product.price_kwd}
                          salePriceKwd={product.sale_price_kwd}
                          locale={locale}
                          size="sm"
                        />
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => openQuickAdd(product)}
                          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-full bg-espresso px-3 py-1.5 text-[11px] font-bold text-cream transition-colors hover:bg-[#2a1810] disabled:opacity-50 cursor-pointer sm:text-xs"
                        >
                          <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {outOfStock ? tProduct("outOfStock") : tProduct("quickAdd")}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Size-Required Quick Add Modal */}
      <Modal
        open={Boolean(quickProduct)}
        onClose={() => setQuickProduct(null)}
        title={
          quickProduct
            ? isArabic
              ? quickProduct.name_ar
              : quickProduct.name_en
            : ""
        }
      >
        {quickProduct && (
          <div className="space-y-4 text-start">
            <div className="flex items-center justify-between">
              <Price
                priceKwd={quickProduct.price_kwd}
                salePriceKwd={quickProduct.sale_price_kwd}
                locale={locale}
                size="lg"
              />
            </div>

            {quickColors.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                  {tProduct("colorLabel")}:{" "}
                  <span className="text-espresso">
                    {quickColorVariant
                      ? localizeColorName(quickColorVariant.color_name, locale)
                      : ""}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {quickColors.map((v) => {
                    const colorLabel = localizeColorName(v.color_name, locale);
                    return (
                      <Swatch
                        key={v.id}
                        colorHex={v.color_hex}
                        label={
                          isArabic ? `اختيار اللون: ${colorLabel}` : `Select color: ${colorLabel}`
                        }
                        selected={selectedColor === v.color_hex}
                        onClick={() => setSelectedColor(v.color_hex)}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {quickVariantsForColor.length > 0 && !quickSingleOption && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                  {quickSchema
                    ? isArabic
                      ? quickSchema.optionLabelAr
                      : quickSchema.optionLabelEn
                    : tProduct("sizeLabel")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {quickVariantsForColor.map((v) => (
                    <Chip
                      key={v.id}
                      selected={chosenVariant?.id === v.id}
                      disabled={v.stock_qty <= 0}
                      onClick={() => setSelectedSize(v.size)}
                    >
                      {v.size}
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              disabled={
                (quickRequiresSize && !chosenVariant) ||
                Boolean(chosenVariant && chosenVariant.stock_qty <= 0)
              }
              onClick={handleConfirmQuickAdd}
              className="w-full"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>
                {quickRequiresSize && !chosenVariant
                  ? tProduct("selectSizeCta")
                  : tProduct("addToCart")}
              </span>
            </Button>
          </div>
        )}
      </Modal>
    </section>
  );
}
