"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Expand,
  Heart,
  MessageCircle,
  Rotate3d,
  Share2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { resolveImageUrl } from "@/lib/images";
import { useSafeReducedMotion } from "@/lib/motion";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type { ImageEntry, ProductMediaKind, ProductVariantRow, ProductWithVariants } from "@/types/db";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import {
  isProductSpin360Qualified,
  Spin360Viewer,
  type SpinFrameItem,
} from "@/components/product/Spin360Viewer";
import type { LightboxSlide } from "@/components/product/FullscreenLightbox";

const LazyFullscreenLightbox = dynamic(
  () => import("@/components/product/FullscreenLightbox"),
  { ssr: false },
);

export interface GallerySlide {
  id: string;
  kind: ProductMediaKind | "main";
  entry: ImageEntry;
  url: string;
  alt: string;
  colorHex: string | null;
}

export function buildOrderedGallerySlides(
  product: ProductWithVariants,
  selectedColor: string,
  locale: string,
): GallerySlide[] {
  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;
  const slides: GallerySlide[] = [];
  const seenUrls = new Set<string>();

  const pushEntry = (
    id: string,
    kind: GallerySlide["kind"],
    entry: ImageEntry | undefined | null,
    alt: string,
    colorHex: string | null = null,
  ) => {
    if (!entry || isPlaceholderImageEntry(entry)) return;
    const url = resolveImageUrl(entry);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    slides.push({ id, kind, entry, url, alt, colorHex });
  };

  // Color-matched extra product_media ordered macro/front/side/back/lifestyle
  const mediaRows = (product.product_media ?? []).filter(
    (m) =>
      m.kind !== "spin_frame" &&
      (!selectedColor || !m.color_hex || m.color_hex.toLowerCase() === selectedColor.toLowerCase()),
  );

  // 1. main
  pushEntry("default-main", "main", product.images.main, name);
  // 2. front / side / back (defaults + media)
  pushEntry("default-front", "front", product.images.front, `${name} — ${isArabic ? "أمام" : "Front"}`);
  for (const row of mediaRows.filter((m) => m.kind === "front")) {
    pushEntry(row.id, row.kind, row.url, (isArabic ? row.alt_ar : row.alt_en) || name, row.color_hex);
  }
  pushEntry("default-side", "side", product.images.side, `${name} — ${isArabic ? "جانب" : "Side"}`);
  for (const row of mediaRows.filter((m) => m.kind === "side")) {
    pushEntry(row.id, row.kind, row.url, (isArabic ? row.alt_ar : row.alt_en) || name, row.color_hex);
  }
  pushEntry("default-back", "back", product.images.back, `${name} — ${isArabic ? "خلف" : "Back"}`);
  for (const row of mediaRows.filter((m) => m.kind === "back")) {
    pushEntry(row.id, row.kind, row.url, (isArabic ? row.alt_ar : row.alt_en) || name, row.color_hex);
  }
  // 3. lifestyle
  for (const [idx, entry] of (product.images.lifestyle ?? []).entries()) {
    pushEntry(
      `default-lifestyle-${idx}`,
      "lifestyle",
      entry,
      isArabic ? `${name} على الأليف` : `${name} on pet`,
    );
  }
  for (const row of mediaRows.filter((m) => m.kind === "lifestyle")) {
    pushEntry(row.id, row.kind, row.url, (isArabic ? row.alt_ar : row.alt_en) || name, row.color_hex);
  }
  // 4. macro / detail
  for (const row of mediaRows.filter((m) => m.kind === "macro" || m.kind === "detail")) {
    pushEntry(row.id, row.kind, row.url, (isArabic ? row.alt_ar : row.alt_en) || name, row.color_hex);
  }

  return slides;
}

interface ProductGalleryProps {
  product: ProductWithVariants;
  locale: AppLocale | string;
  selectedColor: string;
  selectedVariant: ProductVariantRow | null;
}

export function ProductGallery({
  product,
  locale,
  selectedColor,
  selectedVariant,
}: ProductGalleryProps) {
  const t = useTranslations("pdp");
  const tProduct = useTranslations("product");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const reducedMotion = useSafeReducedMotion();

  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);

  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;
  const isWishlisted = wishlistIds.includes(product.id);

  const slides = useMemo(
    () => buildOrderedGallerySlides(product, selectedColor, locale),
    [product, selectedColor, locale],
  );
  const spinFrames = useMemo(
    () => (product.product_media ?? []).filter((m) => m.kind === "spin_frame"),
    [product.product_media],
  );
  const qualifies360 = useMemo(() => isProductSpin360Qualified(product), [product]);
  const hasInteractiveMode = qualifies360 || slides.length > 1;

  const [viewMode, setViewMode] = useState<"gallery" | "interactive">("gallery");
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fullscreenBtnRef = useRef<HTMLButtonElement>(null);

  // IntersectionObserver drives dot indicators accurately in LTR & RTL
  useEffect(() => {
    const root = trackRef.current;
    if (!root || slides.length === 0 || viewMode !== "gallery") return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idxRaw = (entry.target as HTMLElement).dataset.slideIndex;
          const idx = idxRaw ? Number(idxRaw) : -1;
          if (idx >= 0) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let best = 0;
        let bestRatio = -1;
        for (const [idx, r] of ratios.entries()) {
          if (r > bestRatio) {
            bestRatio = r;
            best = idx;
          }
        }
        if (bestRatio > 0.3) {
          setActiveIndex(best);
        }
      },
      { root, threshold: [0.3, 0.65, 0.9] },
    );

    for (const slideEl of slideRefs.current) {
      if (slideEl) observer.observe(slideEl);
    }

    return () => observer.disconnect();
  }, [slides, viewMode]);

  const scrollElIntoView = (targetIdx: number) => {
    const safeIdx = Math.max(0, Math.min(slides.length - 1, targetIdx));
    const targetEl = slideRefs.current[safeIdx];
    if (targetEl) {
      targetEl.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "nearest",
        inline: "start",
      });
    }
    return safeIdx;
  };

  const scrollToSlide = (targetIdx: number) => {
    const safeIdx = scrollElIntoView(targetIdx);
    setActiveIndex(safeIdx);
  };

  // Jump gallery to variant.image_media_id (priority) or color match when variant/color changes
  useEffect(() => {
    if (slides.length === 0 || viewMode !== "gallery") return;
    if (selectedVariant?.image_media_id) {
      const idx = slides.findIndex((s) => s.id === selectedVariant.image_media_id);
      if (idx >= 0) {
        scrollElIntoView(idx);
        return;
      }
    }
    if (selectedColor) {
      const colorIdx = slides.findIndex(
        (s) => s.colorHex && s.colorHex.toLowerCase() === selectedColor.toLowerCase(),
      );
      if (colorIdx >= 0) {
        scrollElIntoView(colorIdx);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVariant?.id, selectedVariant?.image_media_id, selectedColor]);

  const fallbackSpinItems: SpinFrameItem[] = useMemo(
    () => slides.map((s) => ({ id: s.id, entry: s.entry, url: s.url, alt: s.alt })),
    [slides],
  );

  const lightboxSlides: LightboxSlide[] = useMemo(
    () =>
      slides.map((s) => ({
        id: s.id,
        url: s.url,
        alt: s.alt,
        label: s.kind === "macro" ? t("fabricCloseUp") : null,
      })),
    [slides, t],
  );

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch {
        // User dismissed or Web Share blocked -> open fallback modal cleanly
      }
    }
    setShareOpen(true);
  };

  const handleCopyShareLink = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      await navigator.clipboard.writeText(url);
      toast(t("copiedLink"));
      setShareOpen(false);
    } catch {
      toast(url, "info");
    }
  };

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const shareWhatsAppHref = buildWhatsAppUrl(
    isArabic ? `شاهد هذا المنتج من بافيا: ${name} ${shareUrl}` : `Check out ${name} from Pawvia: ${shareUrl}`,
  );

  return (
    <div className="space-y-4">
      {hasInteractiveMode && (
        <div className="flex justify-center sm:justify-start">
          <SegmentedControl
            value={viewMode}
            onChange={(val) => setViewMode(val as "gallery" | "interactive")}
            ariaLabel={t("viewModeLabel")}
            options={[
              { id: "gallery", label: t("modeGallery"), testId: "gallery-tab-gallery" },
              {
                id: "interactive",
                label: qualifies360 ? t("modeSpin360") : t("modeMultiAngle"),
                testId: "gallery-tab-interactive",
              },
            ]}
          />
        </div>
      )}

      {viewMode === "interactive" ? (
        <Spin360Viewer
          product={product}
          spinFrames={spinFrames}
          fallbackFrames={fallbackSpinItems}
          locale={locale}
          active={viewMode === "interactive"}
        />
      ) : (
        <div className="space-y-3" data-testid="pdp-gallery">
          <div className="relative overflow-hidden rounded-[26px] border border-espresso/10 bg-white shadow-paw-card">
            {slides.length === 0 ? (
              <div className="aspect-[4/5] w-full sm:aspect-square">
                <ProductPlaceholder category={product.category} label={name} />
              </div>
            ) : (
              <div
                ref={trackRef}
                role="region"
                aria-roledescription="carousel"
                aria-label={name}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (slides.length <= 1) return;
                  const isPrev = isArabic ? e.key === "ArrowRight" : e.key === "ArrowLeft";
                  const isNext = isArabic ? e.key === "ArrowLeft" : e.key === "ArrowRight";
                  if (isPrev) {
                    e.preventDefault();
                    scrollToSlide((activeIndex - 1 + slides.length) % slides.length);
                  } else if (isNext) {
                    e.preventDefault();
                    scrollToSlide((activeIndex + 1) % slides.length);
                  }
                }}
                className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth no-scrollbar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry"
              >
                {slides.map((slide, idx) => (
                  <div
                    key={slide.id}
                    ref={(el) => {
                      slideRefs.current[idx] = el;
                    }}
                    data-slide-index={idx}
                    className="relative aspect-[4/5] w-full shrink-0 snap-start bg-white sm:aspect-square"
                  >
                    <CroppedImage
                      entry={slide.entry}
                      alt={slide.alt}
                      preload={idx === 0}
                      fetchPriority={idx === 0 ? "high" : undefined}
                      sizes="(max-width: 640px) 80vw, (max-width: 1024px) 92vw, 580px"
                    />
                    {slide.kind === "macro" && (
                      <span className="absolute bottom-3 start-3 rounded-full bg-espresso/85 px-3 py-1 text-xs font-bold text-cream backdrop-blur-xs">
                        {t("fabricCloseUp")}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Overlay Controls: Wishlist, Share, Fullscreen */}
            <div className="absolute top-3 end-3 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const added = toggleWishlist(product.id);
                  toast(
                    added ? tProduct("addedToWishlist") : tProduct("removedFromWishlist"),
                    "info",
                  );
                }}
                aria-label={tProduct("wishlistButtonAria", { name })}
                aria-pressed={isWishlisted}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso/12 bg-white/95 text-espresso shadow-paw-soft hover:bg-peach cursor-pointer"
              >
                <Heart
                  className={cn("h-4.5 w-4.5", isWishlisted ? "fill-[#B52F4B] text-[#B52F4B]" : "text-espresso")}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={handleShare}
                aria-label={t("shareAria")}
                data-testid="pdp-share-button"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso/12 bg-white/95 text-espresso shadow-paw-soft hover:bg-peach cursor-pointer"
              >
                <Share2 className="h-4.5 w-4.5" aria-hidden="true" />
              </button>

              {slides.length > 0 && (
                <button
                  ref={fullscreenBtnRef}
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={t("zoomAria")}
                  data-testid="pdp-fullscreen-button"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso/12 bg-white/95 text-espresso shadow-paw-soft hover:bg-peach cursor-pointer"
                >
                  <Expand className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {qualifies360 && (
              <button
                type="button"
                onClick={() => setViewMode("interactive")}
                className="absolute bottom-3 end-3 z-20 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-espresso px-3.5 py-1.5 text-xs font-bold text-cream shadow-paw-card hover:bg-[#2d1a11] cursor-pointer"
              >
                <Rotate3d className="h-4 w-4" aria-hidden="true" />
                <span>360°</span>
              </button>
            )}

            {/* Desktop Arrows (mirrored cleanly in RTL) */}
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollToSlide((activeIndex - 1 + slides.length) % slides.length)}
                  aria-label={t("prevAngle")}
                  data-testid="gallery-prev"
                  className="hidden sm:flex absolute top-1/2 start-3 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSlide((activeIndex + 1) % slides.length)}
                  aria-label={t("nextAngle")}
                  data-testid="gallery-next"
                  className="hidden sm:flex absolute top-1/2 end-3 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Dot indicators (IntersectionObserver driven) */}
          {slides.length > 1 && (
            <div className="flex items-center justify-center gap-1.5">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={s.alt}
                  aria-current={idx === activeIndex ? "true" : undefined}
                  onClick={() => scrollToSlide(idx)}
                  className="flex h-7 min-w-[28px] items-center justify-center cursor-pointer"
                >
                  <span
                    className={cn(
                      "block h-2 rounded-full transition-all",
                      idx === activeIndex ? "w-6 bg-espresso" : "w-2 bg-espresso/25",
                    )}
                  />
                </button>
              ))}
            </div>
          )}

          {/* Thumbnail strip */}
          {slides.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => scrollToSlide(idx)}
                  aria-label={slide.alt}
                  className={cn(
                    "relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] border-2 bg-white transition-all cursor-pointer",
                    idx === activeIndex
                      ? "border-espresso shadow-paw-soft"
                      : "border-transparent opacity-70 hover:opacity-100",
                  )}
                >
                  <CroppedImage entry={slide.entry} alt={slide.alt} sizes="64px" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lazy Fullscreen Lightbox */}
      {lightboxOpen && (
        <LazyFullscreenLightbox
          key={activeIndex}
          open={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          slides={lightboxSlides}
          initialIndex={activeIndex}
          productName={name}
          returnFocusRef={fullscreenBtnRef}
        />
      )}

      {/* Share Fallback Modal */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={t("shareTitle", { name })}
        closeLabel={tCommon("close")}
      >
        <div className="space-y-3 text-start" data-testid="pdp-share-modal">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-espresso px-5 text-sm font-bold text-cream hover:bg-[#2d1a11] cursor-pointer"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>{t("copyLink")}</span>
          </button>

          <a
            href={shareWhatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-bold text-[#0F2A1A]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t("orderWhatsApp")}</span>
          </a>
        </div>
      </Modal>
    </div>
  );
}
