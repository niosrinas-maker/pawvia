"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronRight,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Ruler,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { categoryToUrlSlug, type AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import { shouldShowDemoContent } from "@/lib/env";
import { formatKWD } from "@/lib/format/currency";
import type { DimensionUnit } from "@/lib/format/dimensions";
import { resolveImageUrl } from "@/lib/images";
import {
  calculateSubscriptionUnitPrice,
  resolveVariantPrices,
  roundKwd,
} from "@/lib/pricing";
import type { GarmentType, SizeGuideSpecies } from "@/lib/size-guide";
import { buildProductWhatsAppUrl, buildWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type {
  BreedRow,
  PetType,
  ProductRatingSummary,
  ProductSize,
  ProductVariantRow,
  ProductWithVariants,
  ReviewRow,
  StoreSettingsBundle,
} from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { DeliveryPromiseBlock } from "@/components/ui/DeliveryPromiseBlock";
import { Drawer } from "@/components/ui/Overlay";
import { Price } from "@/components/ui/Price";
import { ProductCard } from "@/components/ui/ProductCard";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { RatingStars } from "@/components/ui/RatingStars";
import { useToast } from "@/components/ui/Toast";
import { ExpressDeliveryToggle } from "@/components/product/ExpressDeliveryToggle";
import { PetSizeFinder } from "@/components/product/PetSizeFinder";
import { ProductGallery } from "@/components/product/ProductGallery";
import { ProductStoryTabs } from "@/components/product/ProductStoryTabs";
import { RewardsCallout } from "@/components/product/RewardsCallout";
import { SubscribeSaveSelector } from "@/components/product/SubscribeSaveSelector";
import { resolveChosenVariant, VariantPicker } from "@/components/product/VariantPicker";
import { ProductReviewsSection } from "@/components/reviews/ProductReviewsSection";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";

interface ProductDetailClientProps {
  product: ProductWithVariants;
  bundlePartners: ProductWithVariants[];
  relatedProducts: ProductWithVariants[];
  reviews?: ReviewRow[];
  ratingSummary?: ProductRatingSummary | null;
  matchedPet?: { name: string; recommendedSize: ProductSize; species: PetType } | null;
  isSignedIn?: boolean;
  livePaymentsEnabled?: boolean;
  storeSettings?: StoreSettingsBundle;
  breeds?: BreedRow[];
  rewardBalancePoints?: number;
  initialColorParam?: string;
  initialSizeParam?: string;
  locale: AppLocale | string;
}

function subscribeUnitStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("pawvia:unit-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("pawvia:unit-change", callback);
  };
}

function readUnitSnapshot(): DimensionUnit {
  if (typeof window === "undefined") return "in";
  try {
    const saved = window.localStorage.getItem("pawvia:unit");
    return saved === "cm" || saved === "in" ? saved : "in";
  } catch {
    return "in";
  }
}

export function ProductDetailClient({
  product,
  bundlePartners,
  relatedProducts,
  reviews = [],
  ratingSummary = null,
  matchedPet = null,
  isSignedIn = false,
  livePaymentsEnabled = false,
  storeSettings = DEFAULT_STORE_SETTINGS,
  breeds = [],
  rewardBalancePoints = 0,
  initialColorParam,
  initialSizeParam,
  locale,
}: ProductDetailClientProps) {
  const t = useTranslations("pdp");
  const tProduct = useTranslations("product");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const { toast } = useToast();

  const addToCart = useShopStore((s) => s.addToCart);
  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);
  const setPdpStickyBarVisible = useShopStore((s) => s.setPdpStickyBarVisible);

  const isArabic = locale === "ar";
  const isRtl = isArabic;
  const name = isArabic ? product.name_ar : product.name_en;

  const [liveStockByVariant, setLiveStockByVariant] = useState<Record<string, number>>({});

  const variants = useMemo(
    () =>
      (product.product_variants ?? []).map((v) =>
        typeof liveStockByVariant[v.id] === "number"
          ? { ...v, stock_qty: liveStockByVariant[v.id]! }
          : v,
      ),
    [product.product_variants, liveStockByVariant],
  );
  const hydratedProduct = useMemo(
    () => ({ ...product, product_variants: variants }),
    [product, variants],
  );

  const defaultVariant = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
  const isClothing = product.category === "clothing";

  const resolvedInitialColor = useMemo(() => {
    if (initialColorParam) {
      const match = variants.find(
        (v) =>
          v.color_hex.toLowerCase() === initialColorParam.toLowerCase() ||
          v.color_name.toLowerCase() === initialColorParam.toLowerCase(),
      );
      if (match) return match.color_hex;
    }
    return defaultVariant?.color_hex ?? "";
  }, [initialColorParam, variants, defaultVariant?.color_hex]);

  const initialPreselectedSize = useMemo(() => {
    if (initialSizeParam) {
      const match = variants.find(
        (v) => v.size.toLowerCase() === initialSizeParam.toLowerCase(),
      );
      if (match) return match.size;
    }
    if (isClothing) {
      if (
        matchedPet &&
        variants.some((v) => v.size === matchedPet.recommendedSize && v.stock_qty > 0)
      ) {
        return matchedPet.recommendedSize;
      }
      return "";
    }
    return defaultVariant?.size ?? "";
  }, [initialSizeParam, variants, isClothing, matchedPet, defaultVariant?.size]);

  const [selectedColor, setSelectedColor] = useState<string>(resolvedInitialColor);
  const [selectedSize, setSelectedSize] = useState<string>(initialPreselectedSize);
  const [quantity, setQuantity] = useState<number>(1);
  const [sizeDrawerOpen, setSizeDrawerOpen] = useState(false);
  const [stickyBarActive, setStickyBarActive] = useState(false);

  // Dimension unit persisted in localStorage cleanly via useSyncExternalStore
  const unit = useSyncExternalStore<DimensionUnit>(
    subscribeUnitStore,
    readUnitSnapshot,
    () => "in",
  );
  const handleUnitChange = (nextUnit: DimensionUnit) => {
    try {
      window.localStorage.setItem("pawvia:unit", nextUnit);
      window.dispatchEvent(new Event("pawvia:unit-change"));
    } catch {
      // ignore storage failure
    }
  };

  // Subscribe & Save state
  const [purchaseType, setPurchaseType] = useState<"one_time" | "subscription">("one_time");
  const [intervalWeeks, setIntervalWeeks] = useState<2 | 4 | 6>(
    storeSettings.subscription.intervals[1] ?? storeSettings.subscription.intervals[0] ?? 4,
  );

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

  const {
    variantsForColor,
    requiresExplicitSize,
    chosenVariant: selectedVariant,
  } = resolveChosenVariant(hydratedProduct, selectedColor, selectedSize);

  const needsSizeSelection = requiresExplicitSize && !selectedVariant;
  const maxStock = selectedVariant ? Math.max(1, selectedVariant.stock_qty) : 10;
  const isOutOfStock = selectedVariant
    ? selectedVariant.stock_qty <= 0
    : variantsForColor.length > 0 && variantsForColor.every((v) => v.stock_qty <= 0);
  const isLowStock =
    selectedVariant !== null &&
    selectedVariant.stock_qty > 0 &&
    selectedVariant.stock_qty <= selectedVariant.low_stock_threshold;

  // Variant pricing resolution
  const priceInfo = resolveVariantPrices(product, selectedVariant);
  const hasSale = priceInfo.salePriceKwd !== null;
  const subEligible =
    Boolean(product.is_subscribable) &&
    storeSettings.subscription.enabled &&
    purchaseType === "subscription" &&
    isSignedIn;
  const subCalc = calculateSubscriptionUnitPrice(
    priceInfo.effectivePriceKwd,
    product.subscription_discount_percent,
    storeSettings.subscription.default_discount_percent,
  );
  const activeUnitPrice = subEligible ? subCalc.unitPriceKwd : priceInfo.effectivePriceKwd;
  const percentSaved =
    hasSale && priceInfo.basePriceKwd > 0 && priceInfo.salePriceKwd !== null
      ? Math.round(
          ((priceInfo.basePriceKwd - priceInfo.salePriceKwd) / priceInfo.basePriceKwd) * 100,
        )
      : 0;

  // Sync URL query params (?color=&size=) without altering canonical tag, and refresh live variant stock
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (selectedColor) params.set("color", selectedColor);
    else params.delete("color");
    if (selectedVariant?.size) params.set("size", selectedVariant.size);
    else if (selectedSize) params.set("size", selectedSize);
    else params.delete("size");
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [selectedColor, selectedSize, selectedVariant?.size]);

  const variantIdToRefresh = selectedVariant?.id;
  useEffect(() => {
    if (!variantIdToRefresh) return;
    let active = true;
    fetch(`/api/stock?variants=${encodeURIComponent(variantIdToRefresh)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { availability?: Record<string, number> } | null) => {
        if (active && data?.availability) {
          setLiveStockByVariant((prev) => ({ ...prev, ...data.availability }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [variantIdToRefresh]);

  const isWishlisted = wishlistIds.includes(product.id);
  const isDemo = product.tags.includes("demo");
  const showSizeGuide =
    (product.category === "clothing" || product.category === "beds_grooming") &&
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
  const notifyWhatsAppUrl = buildWhatsAppUrl(
    isArabic
      ? `مرحباً! أرجو إشعاري عند توفر ${name} (${selectedVariant?.sku ?? product.sku}).`
      : `Hi Pawvia! Please notify me when ${name} (${selectedVariant?.sku ?? product.sku}) is back in stock.`,
  );

  const handleAddToCart = () => {
    if (needsSizeSelection) {
      sizeChipsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      const firstChip = sizeChipsRef.current?.querySelector<HTMLButtonElement>(
        "button:not([disabled])",
      );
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
        unitPriceKwd: priceInfo.effectivePriceKwd,
        imageUrl: isPlaceholderImageEntry(product.images.main)
          ? ""
          : resolveImageUrl(product.images.main),
        size: selectedVariant?.size ?? null,
        colorName: selectedVariant?.color_name ?? null,
        maxStock: selectedVariant?.stock_qty ?? 50,
        bundleWith: product.bundle_with,
        bundleDiscountPercent: product.bundle_discount_percent,
        purchaseType: subEligible ? "subscription" : "one_time",
        intervalWeeks: subEligible ? intervalWeeks : undefined,
        isSubscribable: Boolean(product.is_subscribable),
        subscriptionDiscountPercent: product.subscription_discount_percent ?? null,
        expressEligible: Boolean(product.express_eligible),
        rewardPointsOverride: product.reward_points ?? null,
        dimensionLabel: selectedVariant?.dimension_label ?? null,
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

  const handleSelectRecommendedVariant = (variant: ProductVariantRow) => {
    setSelectedColor(variant.color_hex);
    setSelectedSize(variant.size);
    setSizeDrawerOpen(false);
    toast(t("sizeAppliedToast", { size: variant.size }));
  };

  const activeSku = selectedVariant?.sku ?? product.sku;
  const freeThreshold = formatKWD(storeSettings.delivery.free_threshold_kwd, locale);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        data-testid="pdp-breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-chocolate-soft"
      >
        <Link href="/" className="hover:text-espresso">
          {tNav("home")}
        </Link>
        <ChevronRight
          className="h-3.5 w-3.5 text-chocolate-soft/70 rtl:rotate-180"
          aria-hidden="true"
        />
        <Link
          href={`/shop/${categoryToUrlSlug(product.category)}`}
          className="hover:text-espresso"
        >
          {tNav(`categories.${product.category}`)}
        </Link>
        <ChevronRight
          className="h-3.5 w-3.5 text-chocolate-soft/70 rtl:rotate-180"
          aria-hidden="true"
        />
        <span className="font-semibold text-espresso">{name}</span>
      </nav>

      {/* Main 2-Column Split: Gallery Start Side + Sticky Buy Box End Side */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="space-y-6 lg:col-span-6">
          <ProductGallery
            product={hydratedProduct}
            locale={locale}
            selectedColor={selectedColor}
            selectedVariant={selectedVariant}
          />

          {/* Desktop Storytelling Tabs directly below Gallery */}
          <div className="hidden lg:block">
            <ProductStoryTabs
              product={hydratedProduct}
              locale={locale}
              settings={storeSettings}
              unit={unit}
              onOpenSizeFinder={() => setSizeDrawerOpen(true)}
              showSizeFinderButton={showSizeGuide}
            />
          </div>
        </div>

        {/* End side: Sticky Buy Box */}
        <div className="space-y-5 text-start lg:sticky lg:top-24 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            {product.is_new && <Badge variant="new">{tProduct("new")}</Badge>}
            {product.is_best_seller && <Badge variant="bestseller">{tProduct("bestSeller")}</Badge>}
            {hasSale && <Badge variant="sale">{tProduct("sale")}</Badge>}
            {matchedPet && (
              <Badge variant="success">
                {tProduct("fitsPet", { name: matchedPet.name })}
              </Badge>
            )}
            {isDemo &&
              shouldShowDemoContent() &&
              process.env.NODE_ENV === "development" && (
                <Badge variant="neutral">{tCommon("demoBadge")}</Badge>
              )}
          </div>

          <h1 className="font-display text-3xl font-bold leading-tight text-espresso sm:text-4xl">
            {name}
          </h1>

          {/* Real Ratings Only */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {ratingSummary && ratingSummary.review_count >= 1 ? (
              <a
                href="#reviews"
                className="inline-flex items-center gap-2 text-xs font-semibold text-chocolate-soft hover:text-espresso"
              >
                <RatingStars
                  rating={ratingSummary.avg_rating}
                  count={ratingSummary.review_count}
                  ariaLabel={tProduct("ratingLabel", { rating: ratingSummary.avg_rating })}
                />
              </a>
            ) : (
              <a
                href="#reviews"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-chocolate-soft hover:text-espresso hover:underline"
              >
                {t("beFirstReview")}
              </a>
            )}

            <span
              data-testid="pdp-sku"
              className="font-mono text-xs font-semibold text-chocolate-soft"
              dir="ltr"
            >
              {tProduct("skuLabel")}: {activeSku}
            </span>
          </div>

          {/* Price Block + Live Stock Badge */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-white px-4 py-3 shadow-paw-soft">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <Price
                priceKwd={priceInfo.basePriceKwd}
                salePriceKwd={
                  subEligible
                    ? activeUnitPrice
                    : priceInfo.salePriceKwd
                }
                locale={locale}
                size="lg"
              />
              {hasSale && percentSaved > 0 && (
                <span className="rounded-full bg-peach px-3 py-0.5 text-xs font-bold text-[#9F2442]">
                  {t("savePercent", { percent: percentSaved })}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOutOfStock ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="low_stock">{tProduct("outOfStock")}</Badge>
                  <a
                    href={notifyWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="pdp-notify-whatsapp"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#9F2442] hover:underline"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("notifyWhatsApp")}</span>
                  </a>
                </div>
              ) : isLowStock && selectedVariant ? (
                <Badge variant="low_stock">
                  {tProduct("onlyLeft", { count: selectedVariant.stock_qty })}
                </Badge>
              ) : (
                <span className="rounded-full bg-success/15 px-3 py-0.5 text-xs font-bold text-espresso">
                  {tProduct("inStock")}
                </span>
              )}
            </div>
          </div>

          {/* Rewards Callout */}
          <RewardsCallout
            product={product}
            activeUnitPriceKwd={activeUnitPrice}
            quantity={quantity}
            rewardsSettings={storeSettings.rewards}
            isSignedIn={isSignedIn}
            rewardBalancePoints={rewardBalancePoints}
          />

          {/* Tactile 44px Variant & Dimension Picker + Find My Size */}
          <div className="space-y-3 rounded-[22px] border border-espresso/10 bg-white p-4 shadow-paw-soft">
            <VariantPicker
              product={hydratedProduct}
              locale={locale}
              selectedColor={selectedColor}
              onColorChange={setSelectedColor}
              selectedSize={selectedSize}
              onSizeChange={(sz) => {
                setSelectedSize(sz);
                setQuantity(1);
              }}
              unit={unit}
              onUnitChange={handleUnitChange}
              hidePriceHeader={true}
              sizeChipsRef={sizeChipsRef}
            />

            {showSizeGuide && (
              <div className="flex justify-end border-t border-espresso/8 pt-2">
                <button
                  type="button"
                  onClick={() => setSizeDrawerOpen(true)}
                  data-testid="pdp-find-size-btn"
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-[#9F2442] hover:underline cursor-pointer"
                >
                  <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("findMySize")}</span>
                </button>
              </div>
            )}
          </div>

          {/* Express Same-Day Delivery Option */}
          <ExpressDeliveryToggle
            product={product}
            expressSettings={storeSettings.express}
            locale={locale}
          />

          {/* Subscribe & Save Option */}
          <SubscribeSaveSelector
            product={product}
            effectiveUnitPriceKwd={priceInfo.effectivePriceKwd}
            subscriptionSettings={storeSettings.subscription}
            isSignedIn={isSignedIn}
            purchaseType={purchaseType}
            intervalWeeks={intervalWeeks}
            onChangePurchaseType={setPurchaseType}
            onChangeIntervalWeeks={setIntervalWeeks}
            locale={locale}
          />

          {/* Quantity + Add to Cart + Wishlist + WhatsApp */}
          <div className="space-y-3 pt-1">
            <div ref={mainCtaRowRef} className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center rounded-full border border-espresso/15 bg-white p-1 shadow-paw-soft">
                <button
                  type="button"
                  aria-label={t("decreaseQty")}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-espresso hover:bg-peach cursor-pointer"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[36px] text-center text-sm font-bold text-espresso">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label={t("increaseQty")}
                  onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-espresso hover:bg-peach cursor-pointer"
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
                data-testid="pdp-add-to-cart"
                className={cn(
                  "flex-1 min-w-[200px]",
                  needsSizeSelection &&
                    !isOutOfStock &&
                    "opacity-60 hover:bg-chocolate active:scale-100",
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
                    isWishlisted ? "fill-[#B52F4B] text-[#B52F4B]" : "text-espresso",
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

            <div data-testid="pdp-trust-summary">
              <DeliveryPromiseBlock
                locale={locale}
                variant="compact"
                livePaymentsEnabled={livePaymentsEnabled}
              />
              <p className="mt-1.5 text-[11px] font-medium text-chocolate-soft">
                {t("deliveryEstimate", { amount: freeThreshold })}
              </p>
            </div>
          </div>

          {/* Mobile Accordions (hidden on desktop where tabs sit cleanly below gallery) */}
          <div className="lg:hidden">
            <ProductStoryTabs
              product={hydratedProduct}
              locale={locale}
              settings={storeSettings}
              unit={unit}
              onOpenSizeFinder={() => setSizeDrawerOpen(true)}
              showSizeFinderButton={showSizeGuide}
            />
          </div>

          {/* Complete the Look Bundle */}
          {bundlePartners.length > 0 && (
            <div className="rounded-[24px] border border-blush/50 bg-peach/50 p-5 shadow-paw-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-espresso">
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
                            <p className="truncate font-display text-sm font-bold text-espresso">
                              {pName}
                            </p>
                            <Price priceKwd={pPrice} locale={locale} size="sm" />
                          </div>
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-espresso/8 pt-2.5">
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
          <h2 className="font-display text-2xl font-bold text-espresso text-start">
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

      {/* Breed & Pet Size Finder Drawer */}
      {showSizeGuide && (
        <Drawer
          open={sizeDrawerOpen}
          onClose={() => setSizeDrawerOpen(false)}
          title={t("findMySize")}
          closeLabel={tCommon("close")}
          side="end"
          isRtl={isRtl}
        >
          <PetSizeFinder
            locale={locale}
            breeds={breeds.length > 0 ? breeds : undefined}
            initialSpecies={allowedSizeSpecies[0] ?? "dog"}
            allowedSpecies={allowedSizeSpecies.length > 0 ? allowedSizeSpecies : ["dog", "cat"]}
            garmentType={garmentType}
            productSizeChart={product.size_chart}
            variants={variants}
            bedClearanceCm={storeSettings.sizing.bed_clearance_cm}
            unit={unit}
            isSignedIn={isSignedIn}
            onSelectSize={
              product.category === "clothing" ? handleSelectRecommendedSize : undefined
            }
            onSelectVariant={
              product.category !== "clothing" ? handleSelectRecommendedVariant : undefined
            }
            onClose={() => setSizeDrawerOpen(false)}
          />
        </Drawer>
      )}

      {/* Mobile Sticky Bottom Add-to-Cart Bar */}
      {stickyBarActive && (
        <div
          data-testid="pdp-sticky-bar"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)" }}
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2.5 border-t border-espresso/12 bg-white/95 px-3 pt-2.5 shadow-paw-elevated backdrop-blur-md lg:hidden"
        >
          <div className="flex min-w-0 shrink-0 flex-col text-start">
            <Price
              priceKwd={priceInfo.basePriceKwd}
              salePriceKwd={subEligible ? activeUnitPrice : priceInfo.salePriceKwd}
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
