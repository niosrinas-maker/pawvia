"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, Heart, ShoppingBag, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import { localizeColorName } from "@/lib/format/colors";
import { resolveImageUrl } from "@/lib/images";
import { useSafeReducedMotion } from "@/lib/motion";
import { useShopStore } from "@/store/shop";
import type { ImageEntry, ProductWithVariants } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { BottomSheet } from "@/components/ui/Overlay";
import { Price } from "@/components/ui/Price";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { RatingStars } from "@/components/ui/RatingStars";
import { Swatch } from "@/components/ui/Swatch";
import { useToast } from "@/components/ui/Toast";
import {
  resolveChosenVariant,
  VariantPicker,
} from "@/components/product/VariantPicker";

export interface ProductCardProps {
  product: ProductWithVariants;
  locale: AppLocale | string;
  rating?: number;
  reviewCount?: number;
  priority?: boolean;
  className?: string;
}

type MediaSlotKind = "studio" | "on_pet" | "macro";

interface CardMediaSlot {
  kind: MediaSlotKind;
  entry: ImageEntry;
  url: string;
  altEn: string;
  altAr: string;
}

function buildCardMediaSlots(product: ProductWithVariants): CardMediaSlot[] {
  const hasPlaceholder = isPlaceholderImageEntry(product.images.main);
  if (hasPlaceholder) return [];

  const slots: CardMediaSlot[] = [];
  const seenUrls = new Set<string>();

  const studioEntry =
    product.images.front && !isPlaceholderImageEntry(product.images.front)
      ? product.images.front
      : product.images.main;
  const studioUrl = resolveImageUrl(studioEntry);
  seenUrls.add(studioUrl);
  slots.push({
    kind: "studio",
    entry: studioEntry,
    url: studioUrl,
    altEn: product.name_en,
    altAr: product.name_ar,
  });

  // On-pet lifestyle photo (from products.images.lifestyle or product_media lifestyle)
  const lifestyleFromMedia = (product.product_media ?? []).find(
    (m) => m.kind === "lifestyle" && m.url && !m.url.startsWith("placeholder://"),
  );
  const lifestyleEntry: ImageEntry | null =
    product.images.lifestyle &&
    product.images.lifestyle.length > 0 &&
    !isPlaceholderImageEntry(product.images.lifestyle[0])
      ? product.images.lifestyle[0]!
      : lifestyleFromMedia
        ? lifestyleFromMedia.url
        : null;

  if (lifestyleEntry) {
    const url = resolveImageUrl(lifestyleEntry);
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      slots.push({
        kind: "on_pet",
        entry: lifestyleEntry,
        url,
        altEn: `${product.name_en} worn by pet`,
        altAr: `${product.name_ar} على الحيوان الأليف`,
      });
    }
  }

  // Macro / detail / secondary angle (from product_media or products.images)
  const macroFromMedia = (product.product_media ?? []).find(
    (m) =>
      (m.kind === "macro" || m.kind === "detail") &&
      m.url &&
      !m.url.startsWith("placeholder://"),
  );
  const secondaryFallback: ImageEntry | null =
    macroFromMedia
      ? macroFromMedia.url
      : product.images.back && !isPlaceholderImageEntry(product.images.back)
        ? product.images.back
        : product.images.side && !isPlaceholderImageEntry(product.images.side)
          ? product.images.side
          : null;

  if (secondaryFallback) {
    const url = resolveImageUrl(secondaryFallback);
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      slots.push({
        kind: "macro",
        entry: secondaryFallback,
        url,
        altEn: `${product.name_en} texture close-up`,
        altAr: `${product.name_ar} تفصيل قريب`,
      });
    }
  }

  return slots;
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
  const reducedMotion = useSafeReducedMotion();

  const addToCart = useShopStore((s) => s.addToCart);
  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);
  const activePet = useShopStore((s) => s.activePet);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [hoverTriggered, setHoverTriggered] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [decodedUrls, setDecodedUrls] = useState<Record<string, boolean>>({});
  const [touchCycleIndex, setTouchCycleIndex] = useState<number | null>(null);

  const cardRef = useRef<HTMLElement>(null);
  const quickAddTriggerRef = useRef<HTMLButtonElement>(null);

  const resolvedReviewCount = reviewCount ?? product.rating_summary?.review_count ?? 0;
  const resolvedRating = rating ?? product.rating_summary?.avg_rating ?? 0;

  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;
  const isWishlisted = wishlistIds.includes(product.id);
  const variants = product.product_variants ?? [];
  const defaultVariant = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
  const isClothing = product.category === "clothing";

  const [selectedColor, setSelectedColor] = useState<string>(defaultVariant?.color_hex ?? "");
  const initialResolution = resolveChosenVariant(product, selectedColor, "");
  const [selectedSize, setSelectedSize] = useState<string>(() =>
    initialResolution.requiresExplicitSize ? "" : (defaultVariant?.size ?? ""),
  );

  const { requiresExplicitSize, chosenVariant } = resolveChosenVariant(
    product,
    selectedColor,
    selectedSize,
  );
  const needsQuickAddSize = requiresExplicitSize && !chosenVariant;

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

  const mediaSlots = useMemo(() => buildCardMediaSlots(product), [product]);
  const hasPlaceholder = mediaSlots.length === 0;
  const primarySlot = mediaSlots[0] ?? null;

  // Hover reveals on-pet for clothing, otherwise macro/detail (or secondary studio view)
  const hoverTargetSlot = useMemo(() => {
    if (mediaSlots.length <= 1) return null;
    if (isClothing) {
      return mediaSlots.find((s) => s.kind === "on_pet") ?? mediaSlots[1] ?? null;
    }
    return mediaSlots.find((s) => s.kind === "macro") ?? mediaSlots[1] ?? null;
  }, [mediaSlots, isClothing]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const touchMq = window.matchMedia("(hover: none)");
    const updateTouch = () => setIsTouchDevice(touchMq.matches);
    updateTouch();
    touchMq.addEventListener?.("change", updateTouch);
    return () => touchMq.removeEventListener?.("change", updateTouch);
  }, []);

  // Close desktop popover on outside click / Escape
  useEffect(() => {
    if (!quickAddOpen || !isDesktopViewport) return;
    const onPointerDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQuickAddOpen(false);
        quickAddTriggerRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [quickAddOpen, isDesktopViewport]);

  const decodeSlotImage = (slot: CardMediaSlot | null) => {
    if (!slot || typeof window === "undefined") return;
    if (decodedUrls[slot.url]) return;
    const loader = new window.Image();
    loader.src = slot.url;
    const markDecoded = () => {
      setDecodedUrls((prev) => (prev[slot.url] ? prev : { ...prev, [slot.url]: true }));
    };
    if (typeof loader.decode === "function") {
      loader.decode().then(markDecoded).catch(markDecoded);
    } else {
      loader.onload = markDecoded;
    }
  };

  const handleIntentStart = () => {
    setHovered(true);
    if (!hoverTriggered) {
      setHoverTriggered(true);
      decodeSlotImage(hoverTargetSlot);
    }
  };

  const handleIntentEnd = () => {
    setHovered(false);
  };

  // Default touch media preference for clothing when explicitly configured
  const touchDefaultIndex = useMemo(() => {
    if (!isTouchDevice || !isClothing || STORE_CONFIG.cardDefaultMediaTouch !== "on_pet") {
      return 0;
    }
    const onPetIdx = mediaSlots.findIndex((s) => s.kind === "on_pet");
    return onPetIdx >= 0 ? onPetIdx : 0;
  }, [isTouchDevice, isClothing, mediaSlots]);

  const activeTouchIndex =
    touchCycleIndex !== null ? touchCycleIndex % Math.max(1, mediaSlots.length) : touchDefaultIndex;
  const activeTouchSlot = mediaSlots[activeTouchIndex] ?? primarySlot;

  const handleCycleTouchMedia = () => {
    if (mediaSlots.length <= 1) return;
    const nextIdx = (activeTouchIndex + 1) % mediaSlots.length;
    const nextSlot = mediaSlots[nextIdx];
    if (nextSlot) {
      setHoverTriggered(true);
      decodeSlotImage(nextSlot);
    }
    setTouchCycleIndex(nextIdx);
  };

  const uniqueColors = Array.from(new Map(variants.map((v) => [v.color_hex, v])).values());
  const visibleSwatches = uniqueColors.slice(0, 4);
  const extraColorCount = Math.max(0, uniqueColors.length - 4);

  const rawKeySpec = isArabic ? product.key_spec_ar : product.key_spec_en;
  const keySpec = rawKeySpec ? rawKeySpec.trim().slice(0, 24) : "";

  const primaryUrl = primarySlot ? primarySlot.url : "";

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
      imageUrl: primaryUrl,
      size: chosenVariant?.size ?? null,
      colorName: chosenVariant?.color_name ?? null,
      maxStock: chosenVariant?.stock_qty ?? 50,
      bundleWith: product.bundle_with,
      bundleDiscountPercent: product.bundle_discount_percent,
    });
    setQuickAddOpen(false);
    toast(t("addedToCart", { name }));
  };

  const openQuickAdd = () => {
    if (variants.length <= 1) {
      handleConfirmQuickAdd();
      return;
    }
    if (requiresExplicitSize) {
      setSelectedSize("");
    }
    const desktopMatch =
      typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
    setIsDesktopViewport(desktopMatch);
    setQuickAddOpen((prev) => (desktopMatch ? !prev : true));
  };

  const handleWishlist = () => {
    const added = toggleWishlist(product.id);
    toast(added ? t("addedToWishlist") : t("removedFromWishlist"), "info");
  };

  const showHoverLayer =
    Boolean(hoverTargetSlot) &&
    hoverTriggered &&
    decodedUrls[hoverTargetSlot!.url] &&
    !isTouchDevice;

  const displayedTouchSlot =
    touchCycleIndex !== null &&
    activeTouchSlot &&
    (decodedUrls[activeTouchSlot.url] || activeTouchIndex === touchDefaultIndex)
      ? activeTouchSlot
      : isTouchDevice && isClothing && STORE_CONFIG.cardDefaultMediaTouch === "on_pet"
        ? (mediaSlots[touchDefaultIndex] ?? primarySlot)
        : primarySlot;

  const currentMediaKind = (isTouchDevice ? displayedTouchSlot : hovered && showHoverLayer ? hoverTargetSlot : primarySlot)?.kind ?? "studio";

  const mediaToggleLabel =
    currentMediaKind === "on_pet"
      ? t("toggleMediaOnPet")
      : currentMediaKind === "macro"
        ? t("toggleMediaMacro")
        : t("toggleMediaStudio");

  return (
    <>
      <article
        ref={cardRef}
        data-testid={`product-card-${product.slug}`}
        onPointerEnter={handleIntentStart}
        onPointerLeave={handleIntentEnd}
        onFocus={handleIntentStart}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            handleIntentEnd();
          }
        }}
        onTouchStart={() => {
          if (!hoverTriggered) {
            setHoverTriggered(true);
            decodeSlotImage(hoverTargetSlot);
          }
        }}
        className={cn(
          "group relative flex flex-col overflow-visible rounded-[24px] border border-espresso/8 bg-white p-3 shadow-paw-card transition-transform duration-300 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
          className,
        )}
      >
        {/* Fixed 4/5 aspect media stage (CLS = 0) */}
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[18px] bg-peach/55">
          <Link
            href={`/product/${product.slug}`}
            className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep"
            aria-label={name}
          >
            {hasPlaceholder || !primarySlot ? (
              <ProductPlaceholder category={product.category} label={name} />
            ) : (
              <>
                <CroppedImage
                  entry={isTouchDevice && displayedTouchSlot ? displayedTouchSlot.entry : primarySlot.entry}
                  alt={
                    isArabic
                      ? (isTouchDevice && displayedTouchSlot ? displayedTouchSlot.altAr : primarySlot.altAr)
                      : (isTouchDevice && displayedTouchSlot ? displayedTouchSlot.altEn : primarySlot.altEn)
                  }
                  priority={priority}
                  fetchPriority={priority ? "high" : undefined}
                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 280px"
                  imgClassName="transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />

                {/* Lazy hover/focus crossfade layer: only mounted after hover/focus decode */}
                {showHoverLayer && hoverTargetSlot && (
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute inset-0",
                      reducedMotion ? "transition-none" : "transition-opacity duration-[250ms]",
                      hovered ? "opacity-100" : "opacity-0",
                    )}
                  >
                    <CroppedImage
                      entry={hoverTargetSlot.entry}
                      alt={isArabic ? hoverTargetSlot.altAr : hoverTargetSlot.altEn}
                      sizes="(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 280px"
                    />
                  </div>
                )}
              </>
            )}
          </Link>

          {/* Top-start status badges */}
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

          {/* Wishlist toggle: 44px touch target, solid white bg, >= 4.5:1 icon contrast */}
          <button
            type="button"
            onClick={handleWishlist}
            aria-label={t("wishlistButtonAria", { name })}
            aria-pressed={isWishlisted}
            className="absolute top-3 end-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-espresso/15 bg-white text-espresso shadow-paw-card transition-colors hover:bg-peach focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep cursor-pointer"
          >
            <Heart
              strokeWidth={2.2}
              className={cn(
                "h-4.5 w-4.5",
                isWishlisted ? "fill-[#B52F4B] text-[#B52F4B]" : "text-espresso",
              )}
              aria-hidden="true"
            />
          </button>

          {/* Touch-only 44px media cycle toggle pill ("On pet / Close-up") */}
          {mediaSlots.length > 1 && (
            <button
              type="button"
              onClick={handleCycleTouchMedia}
              aria-pressed={touchCycleIndex !== null && touchCycleIndex !== touchDefaultIndex}
              aria-label={mediaToggleLabel}
              data-testid={`media-toggle-${product.slug}`}
              className="absolute bottom-2.5 start-2.5 z-10 hidden min-h-[44px] items-center gap-1.5 rounded-full border border-espresso/15 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-espresso shadow-paw-soft backdrop-blur-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep [@media(hover:none)]:inline-flex [@media(pointer:coarse)]:inline-flex cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
              <span>{mediaToggleLabel}</span>
            </button>
          )}
        </div>

        {/* Fixed-height body container prevents layout shift during hover/focus reveal */}
        <div className="flex flex-1 flex-col gap-2 px-1.5 pt-3.5 pb-1">
          {resolvedReviewCount >= 1 && (
            <div className="flex items-center justify-between gap-2">
              <RatingStars
                rating={resolvedRating}
                count={resolvedReviewCount}
                ariaLabel={t("ratingLabel", { rating: resolvedRating })}
              />
            </div>
          )}

          <Link
            href={`/product/${product.slug}`}
            className="line-clamp-2 font-display text-base font-semibold leading-snug text-espresso transition-colors hover:text-blush-deep text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep"
          >
            {name}
          </Link>

          <Price
            priceKwd={product.price_kwd}
            salePriceKwd={product.sale_price_kwd}
            locale={locale}
            className="w-full"
          />

          {/* Reveal row: color swatches (up to 4 + +n), key-spec badge, and one-tap Quick Add */}
          <div
            className={cn(
              "mt-auto space-y-2.5 pt-1.5 transition-opacity duration-200 motion-reduce:transition-none",
              "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:opacity-100",
              quickAddOpen && "opacity-100",
            )}
          >
            {(visibleSwatches.length > 0 || keySpec) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {visibleSwatches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {visibleSwatches.map((v) => {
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
                    {extraColorCount > 0 && (
                      <span className="inline-flex h-6 items-center rounded-full bg-peach px-2 text-[11px] font-bold text-espresso">
                        +{extraColorCount}
                      </span>
                    )}
                  </div>
                )}

                {keySpec && (
                  <span className="max-w-full truncate rounded-full bg-peach px-2.5 py-0.5 text-[11px] font-bold text-espresso">
                    {keySpec}
                  </span>
                )}
              </div>
            )}

            <Button
              ref={quickAddTriggerRef}
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={openQuickAdd}
              disabled={variants.length > 0 && totalStock === 0}
              aria-expanded={variants.length > 1 ? quickAddOpen : undefined}
              data-testid={`quick-add-${product.slug}`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {variants.length > 0 && totalStock === 0 ? t("outOfStock") : t("quickAdd")}
              </span>
            </Button>
          </div>
        </div>

        {/* Desktop Anchored Quick-Add Popover (>= 768px) */}
        {quickAddOpen && isDesktopViewport && (
          <div
            role="dialog"
            aria-label={name}
            data-testid={`quick-add-popover-${product.slug}`}
            className="absolute inset-x-2 bottom-2 z-30 rounded-[20px] border border-espresso/15 bg-white p-4 shadow-paw-elevated"
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-espresso/10 pb-2">
              <p className="line-clamp-1 font-display text-sm font-bold text-espresso text-start">
                {name}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuickAddOpen(false);
                  quickAddTriggerRef.current?.focus();
                }}
                aria-label={tCommon("close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3.5">
              <VariantPicker
                product={product}
                locale={locale}
                selectedColor={selectedColor}
                onColorChange={setSelectedColor}
                selectedSize={selectedSize}
                onSizeChange={setSelectedSize}
                compact={true}
              />

              <Button
                variant="primary"
                size="md"
                className="w-full"
                disabled={needsQuickAddSize || !chosenVariant || chosenVariant.stock_qty <= 0}
                onClick={handleConfirmQuickAdd}
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span>{needsQuickAddSize ? t("selectSizeCta") : t("addToCart")}</span>
              </Button>
            </div>
          </div>
        )}
      </article>

      {/* Mobile Quick-Add Bottom Sheet (< 768px) */}
      <BottomSheet
        open={quickAddOpen && !isDesktopViewport}
        onClose={() => setQuickAddOpen(false)}
        title={name}
        closeLabel={tCommon("close")}
      >
        <div className="space-y-5 text-start" data-testid={`quick-add-sheet-${product.slug}`}>
          <VariantPicker
            product={product}
            locale={locale}
            selectedColor={selectedColor}
            onColorChange={setSelectedColor}
            selectedSize={selectedSize}
            onSizeChange={setSelectedSize}
          />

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
