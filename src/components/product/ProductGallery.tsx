"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Expand,
  Heart,
  MessageCircle,
  Rotate3d,
  Search,
  Share2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { resolveImageCrop, resolveImageUrl } from "@/lib/images";
import { useSafeReducedMotion } from "@/lib/motion";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import {
  SCROLL_CLOSE_THRESHOLD,
  ZOOM,
  computeAvailableFlyoutWidth,
  computeHoverZoomGeometry,
  hasClippingAncestor,
  isPointerInsideImageArea,
  meetsZoomQualityGate,
  shouldUseInFrameFallback,
  type HoverZoomMode,
} from "@/lib/zoom";
import { useShopStore } from "@/store/shop";
import type {
  ImageCrop,
  ImageEntry,
  ProductMediaKind,
  ProductVariantRow,
  ProductWithVariants,
} from "@/types/db";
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
  highResUrl: string;
  crop: ImageCrop | null;
  alt: string;
  colorHex: string | null;
}

export function isZoomableSlide(slide: GallerySlide | undefined): boolean {
  if (!slide || !slide.url) return false;
  const kindStr = slide.kind as string;
  return kindStr !== "spin_frame" && kindStr !== "video";
}

function subscribePointerCapability(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mqFine = window.matchMedia("(hover: hover) and (pointer: fine)");
  const mqLg = window.matchMedia("(min-width: 1024px)");
  mqFine.addEventListener("change", callback);
  mqLg.addEventListener("change", callback);
  return () => {
    mqFine.removeEventListener("change", callback);
    mqLg.removeEventListener("change", callback);
  };
}

function getPointerFineDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return (
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    window.matchMedia("(min-width: 1024px)").matches
  );
}

function getPointerFineServerSnapshot(): boolean {
  return false;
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
    slides.push({
      id,
      kind,
      entry,
      url,
      highResUrl: url,
      crop: resolveImageCrop(entry),
      alt,
      colorHex,
    });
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

interface HighResMeta {
  naturalWidth: number;
  naturalHeight: number;
  status: "loading" | "ready" | "error";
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
  const canHoverDesktop = useSyncExternalStore(
    subscribePointerCapability,
    getPointerFineDesktopSnapshot,
    getPointerFineServerSnapshot,
  );

  const wishlistIds = useShopStore((s) => s.wishlistIds);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);

  const isArabic = locale === "ar";
  const isRtl = isArabic;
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
  // Tracks slides that failed the 1.8x quality gate so hint hides cleanly without per-move re-renders
  const [lowResSlideIds, setLowResSlideIds] = useState<Record<string, true>>({});

  const zoomWrapperRef = useRef<HTMLDivElement>(null);
  const mainFrameRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fullscreenBtnRef = useRef<HTMLButtonElement>(null);

  // Refs driving rAF hover zoom with ZERO React state updates per pointermove
  const highResCacheRef = useRef<Map<string, HighResMeta>>(new Map());
  const zoomingRef = useRef(false);
  const zoomModeRef = useRef<HoverZoomMode>("flyout");
  const flyoutMaxWidthRef = useRef(480);
  const startScrollYRef = useRef(0);
  const latestPointerRef = useRef<{ x: number; y: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const slideTapStartRef = useRef<{ x: number; y: number; pointerType: string } | null>(null);
  const scheduleZoomRef = useRef<(() => void) | null>(null);

  const activeSlide = slides[activeIndex] ?? slides[0];
  const activeSlideIsZoomable = viewMode === "gallery" && isZoomableSlide(activeSlide);
  const activeSlideSuppressed = Boolean(activeSlide && lowResSlideIds[activeSlide.id]);

  const stopZoom = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    zoomingRef.current = false;
    latestPointerRef.current = null;
    const wrapper = zoomWrapperRef.current;
    if (wrapper) {
      wrapper.dataset.zooming = "false";
    }
  }, []);

  const ensureHighResLoaded = useCallback(
    (slide: GallerySlide | undefined) => {
      if (!slide || !isZoomableSlide(slide)) return null;
      const url = slide.highResUrl;
      const existing = highResCacheRef.current.get(url);
      if (existing) return existing;

      const meta: HighResMeta = { naturalWidth: 0, naturalHeight: 0, status: "loading" };
      highResCacheRef.current.set(url, meta);

      const img = new window.Image();
      img.decoding = "async";
      img.onload = () => {
        const cropW = slide.crop ? Math.max(0.05, Math.min(1, slide.crop.w)) : 1;
        const effectiveNatW = img.naturalWidth * cropW;
        meta.naturalWidth = img.naturalWidth;
        meta.naturalHeight = img.naturalHeight;
        meta.status = "ready";

        const frameWidth = mainFrameRef.current?.getBoundingClientRect().width ?? 0;
        if (frameWidth > 0 && !meetsZoomQualityGate(effectiveNatW, frameWidth)) {
          setLowResSlideIds((prev) => (prev[slide.id] ? prev : { ...prev, [slide.id]: true }));
          if (zoomingRef.current) stopZoom();
        } else if (zoomingRef.current) {
          scheduleZoomRef.current?.();
        }
      };
      img.onerror = () => {
        meta.status = "error";
        setLowResSlideIds((prev) => (prev[slide.id] ? prev : { ...prev, [slide.id]: true }));
        if (zoomingRef.current) stopZoom();
      };
      img.src = url;
      return meta;
    },
    [stopZoom],
  );

  const flushZoomFrame = useCallback(() => {
    rafIdRef.current = null;
    if (!zoomingRef.current || !latestPointerRef.current) return;

    const wrapper = zoomWrapperRef.current;
    const frame = mainFrameRef.current;
    const slide = slides[activeIndex];
    if (!wrapper || !frame || !slide || !isZoomableSlide(slide)) {
      stopZoom();
      return;
    }

    const meta = highResCacheRef.current.get(slide.highResUrl);
    if (!meta || meta.status !== "ready") {
      return;
    }

    const frameRect = frame.getBoundingClientRect();
    const cropW = slide.crop ? Math.max(0.05, Math.min(1, slide.crop.w)) : 1;
    const cropH = slide.crop ? Math.max(0.05, Math.min(1, slide.crop.h)) : 1;
    const effectiveNatW = meta.naturalWidth * cropW;
    const effectiveNatH = meta.naturalHeight * cropH;

    if (!meetsZoomQualityGate(effectiveNatW, frameRect.width)) {
      stopZoom();
      setLowResSlideIds((prev) => (prev[slide.id] ? prev : { ...prev, [slide.id]: true }));
      return;
    }

    const pointerX = latestPointerRef.current.x - frameRect.left;
    const pointerY = latestPointerRef.current.y - frameRect.top;
    const objectFit = "cover" as const;

    const geometry = computeHoverZoomGeometry({
      pointerX,
      pointerY,
      containerW: frameRect.width,
      containerH: frameRect.height,
      naturalW: effectiveNatW,
      naturalH: effectiveNatH,
      objectFit,
      mode: zoomModeRef.current,
      zoomFactor: ZOOM,
      flyoutW: flyoutMaxWidthRef.current,
      flyoutH: frameRect.height,
      crop: slide.crop,
    });

    const inside = isPointerInsideImageArea(
      pointerX,
      pointerY,
      frameRect.width,
      frameRect.height,
      geometry.contentRect,
      objectFit,
    );
    if (!inside) {
      wrapper.dataset.zooming = "false";
      return;
    }

    wrapper.dataset.zoomMode = geometry.inFrame ? "in_frame" : "flyout";
    wrapper.dataset.zooming = "true";
    wrapper.style.setProperty("--lens-x", `${geometry.lensX.toFixed(1)}px`);
    wrapper.style.setProperty("--lens-y", `${geometry.lensY.toFixed(1)}px`);
    wrapper.style.setProperty("--lens-w", `${geometry.lensW.toFixed(1)}px`);
    wrapper.style.setProperty("--lens-h", `${geometry.lensH.toFixed(1)}px`);
    wrapper.style.setProperty("--flyout-w", `${geometry.flyoutRenderW.toFixed(1)}px`);
    wrapper.style.setProperty("--flyout-h", `${geometry.flyoutRenderH.toFixed(1)}px`);
    wrapper.style.setProperty("--inframe-x", `${geometry.lensX.toFixed(1)}px`);
    wrapper.style.setProperty("--inframe-y", `${geometry.lensY.toFixed(1)}px`);
    wrapper.style.setProperty("--inframe-w", `${geometry.lensW.toFixed(1)}px`);
    wrapper.style.setProperty("--inframe-h", `${geometry.lensH.toFixed(1)}px`);
    wrapper.style.setProperty("--zoom-bg-image", `url("${slide.highResUrl.replace(/"/g, '\\"')}")`);
    wrapper.style.setProperty(
      "--zoom-bg-size",
      `${geometry.bgSizeW.toFixed(1)}px ${geometry.bgSizeH.toFixed(1)}px`,
    );
    wrapper.style.setProperty(
      "--zoom-bg-pos",
      `${geometry.bgPosX.toFixed(1)}px ${geometry.bgPosY.toFixed(1)}px`,
    );
  }, [activeIndex, slides, stopZoom]);

  const scheduleZoomUpdate = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(flushZoomFrame);
  }, [flushZoomFrame]);

  useEffect(() => {
    scheduleZoomRef.current = scheduleZoomUpdate;
  }, [scheduleZoomUpdate]);

  const beginZoom = useCallback(
    (clientX: number, clientY: number) => {
      if (!canHoverDesktop || viewMode !== "gallery" || lightboxOpen) return;
      const slide = slides[activeIndex];
      if (!slide || !isZoomableSlide(slide)) return;

      const meta = ensureHighResLoaded(slide);
      const wrapper = zoomWrapperRef.current;
      const frame = mainFrameRef.current;
      if (!wrapper || !frame) return;

      const availableW = computeAvailableFlyoutWidth(
        wrapper.getBoundingClientRect(),
        window.innerWidth,
        isRtl,
      );
      const clipped = hasClippingAncestor(wrapper);
      const useInFrame = shouldUseInFrameFallback(availableW, clipped);

      zoomModeRef.current = useInFrame ? "in_frame" : "flyout";
      flyoutMaxWidthRef.current = useInFrame
        ? frame.getBoundingClientRect().width
        : Math.min(availableW, Math.round(frame.getBoundingClientRect().width * 1.15));
      startScrollYRef.current = window.scrollY;
      zoomingRef.current = true;
      latestPointerRef.current = { x: clientX, y: clientY };

      if (meta && meta.status === "ready") {
        scheduleZoomUpdate();
      }
    },
    [canHoverDesktop, viewMode, lightboxOpen, slides, activeIndex, ensureHighResLoaded, isRtl, scheduleZoomUpdate],
  );

  // Close zoom on slide change, mode switch, lightbox open, Escape, scroll > 80px, or window blur
  useEffect(() => {
    stopZoom();
  }, [activeIndex, viewMode, lightboxOpen, stopZoom]);

  useEffect(() => {
    if (!canHoverDesktop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && zoomingRef.current) {
        stopZoom();
      }
    };
    const onScroll = () => {
      if (!zoomingRef.current) return;
      if (Math.abs(window.scrollY - startScrollYRef.current) > SCROLL_CLOSE_THRESHOLD) {
        stopZoom();
      }
    };
    const onBlur = () => {
      if (zoomingRef.current) stopZoom();
    };
    const onResize = () => {
      if (zoomingRef.current) stopZoom();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
      stopZoom();
    };
  }, [canHoverDesktop, stopZoom]);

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
    stopZoom();
    const safeIdx = scrollElIntoView(targetIdx);
    setActiveIndex(safeIdx);
  };

  const handleThumbKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (slides.length <= 1) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const next = (activeIndex + delta + slides.length) % slides.length;
      scrollToSlide(next);
      thumbRefs.current[next]?.focus();
    }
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
        highResUrl: s.highResUrl,
        alt: s.alt,
        label: s.kind === "macro" ? t("fabricCloseUp") : null,
        crop: s.crop,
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

  const handleMainPointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !canHoverDesktop) return;
    beginZoom(e.clientX, e.clientY);
  };

  const handleMainPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !canHoverDesktop) return;
    if (!zoomingRef.current) {
      beginZoom(e.clientX, e.clientY);
      return;
    }
    latestPointerRef.current = { x: e.clientX, y: e.clientY };
    scheduleZoomUpdate();
  };

  const handleMainPointerLeave = () => {
    stopZoom();
  };

  const handleSlidePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    slideTapStartRef.current = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
  };

  const handleSlidePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = slideTapStartRef.current;
    slideTapStartRef.current = null;
    if (!start || slides.length === 0) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return;
    // Do not hijack clicks on overlay buttons inside the frame
    if ((e.target as HTMLElement).closest("button")) return;
    stopZoom();
    setLightboxOpen(true);
  };

  const showHintPill =
    slides.length > 0 &&
    activeSlideIsZoomable &&
    (!canHoverDesktop || !activeSlideSuppressed);

  return (
    <div className="space-y-4">
      {hasInteractiveMode && (
        <div className="flex justify-center sm:justify-start">
          <SegmentedControl
            value={viewMode}
            onChange={(val) => {
              stopZoom();
              setViewMode(val as "gallery" | "interactive");
            }}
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
          {/* Desktop: inline-start 72px vertical rail + main frame; flyout sits on inline-end inside wrapper */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
            <div
              ref={zoomWrapperRef}
              data-zooming="false"
              data-zoom-mode="flyout"
              className="pdp-zoom-wrapper relative min-w-0 flex-1"
            >
              <div
                ref={mainFrameRef}
                onPointerEnter={handleMainPointerEnter}
                onPointerMove={handleMainPointerMove}
                onPointerLeave={handleMainPointerLeave}
                onFocusCapture={() => {
                  if (canHoverDesktop && activeSlide) {
                    ensureHighResLoaded(activeSlide);
                  }
                }}
                className="relative overflow-hidden rounded-[26px] border border-espresso/10 bg-white shadow-paw-card"
              >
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
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        stopZoom();
                        setLightboxOpen(true);
                        return;
                      }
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
                    className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth no-scrollbar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry cursor-zoom-in"
                  >
                    {slides.map((slide, idx) => (
                      <div
                        key={slide.id}
                        ref={(el) => {
                          slideRefs.current[idx] = el;
                        }}
                        data-slide-index={idx}
                        onPointerDown={handleSlidePointerDown}
                        onPointerUp={handleSlidePointerUp}
                        className="relative aspect-[4/5] w-full shrink-0 snap-start bg-white sm:aspect-square"
                      >
                        <CroppedImage
                          entry={slide.entry}
                          alt={slide.alt}
                          preload={idx === 0}
                          fetchPriority={idx === 0 ? "high" : undefined}
                          sizes={
                            slides.length > 1
                              ? "(max-width: 640px) 80vw, (max-width: 1024px) 92vw, 500px"
                              : "(max-width: 640px) 80vw, (max-width: 1024px) 92vw, 580px"
                          }
                        />
                        {slide.kind === "macro" && (
                          <span className="pointer-events-none absolute bottom-3 start-3 rounded-full bg-espresso/85 px-3 py-1 text-xs font-bold text-cream backdrop-blur-xs">
                            {t("fabricCloseUp")}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Dotted-grid hover lens (pointer-events-none, CSS-var driven) */}
                {canHoverDesktop && activeSlideIsZoomable && (
                  <>
                    <div
                      aria-hidden="true"
                      data-testid="pdp-zoom-lens"
                      className="pdp-zoom-lens"
                    />
                    <div
                      aria-hidden="true"
                      data-testid="pdp-zoom-inframe"
                      className="pdp-zoom-inframe"
                    />
                  </>
                )}

                {/* Subtle zoom/expand hint pill (fades out while zooming; hidden when quality gate suppresses hover zoom) */}
                {showHintPill && (
                  <span
                    data-testid="pdp-zoom-hint"
                    className={cn(
                      "pdp-zoom-hint pointer-events-none absolute start-3 z-15 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-3 py-1 text-xs font-semibold text-espresso shadow-paw-soft backdrop-blur-xs",
                      activeSlide?.kind === "macro" ? "bottom-12" : "bottom-3",
                    )}
                  >
                    <Search className="h-3.5 w-3.5 text-berry" aria-hidden="true" />
                    <span>{canHoverDesktop ? t("hoverToZoom") : t("tapToExpand")}</span>
                  </span>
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
                      className={cn(
                        "h-4.5 w-4.5",
                        isWishlisted ? "fill-berry text-berry" : "text-espresso",
                      )}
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
                      onClick={() => {
                        stopZoom();
                        setLightboxOpen(true);
                      }}
                      aria-label={t("openFullscreen")}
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
                    onClick={() => {
                      stopZoom();
                      setViewMode("interactive");
                    }}
                    className="absolute bottom-3 end-3 z-20 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-espresso px-3.5 py-1.5 text-xs font-bold text-cream shadow-paw-card hover:bg-espresso/90 cursor-pointer"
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
                      aria-label={t("prevImage")}
                      data-testid="gallery-prev"
                      className="hidden sm:flex absolute top-1/2 start-3 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSlide((activeIndex + 1) % slides.length)}
                      aria-label={t("nextImage")}
                      data-testid="gallery-next"
                      className="hidden sm:flex absolute top-1/2 end-3 z-20 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>

              {/* Side Zoom Flyout inside gallery wrapper (NOT a portal), inline-end side so RTL mirrors automatically */}
              {canHoverDesktop && activeSlideIsZoomable && (
                <div
                  aria-hidden="true"
                  data-testid="pdp-zoom-flyout"
                  className="pdp-zoom-flyout hidden lg:block start-[calc(100%+16px)]"
                />
              )}
            </div>

            {/* Thumbnail rail: horizontal below main frame on < lg, 72px vertical scrollable rail on inline-start at lg+ */}
            {slides.length > 1 && (
              <div
                data-testid="pdp-thumb-rail"
                onKeyDown={handleThumbKeyDown}
                className="flex flex-row items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar lg:order-first lg:max-h-[500px] lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-stretch lg:overflow-x-hidden lg:overflow-y-auto lg:pb-0"
              >
                {slides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    ref={(el) => {
                      thumbRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => scrollToSlide(idx)}
                    aria-label={slide.alt}
                    aria-current={idx === activeIndex ? "true" : undefined}
                    data-testid={`gallery-thumb-${idx}`}
                    className={cn(
                      "relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] border-2 bg-white transition-all cursor-pointer lg:h-[72px] lg:w-[72px]",
                      idx === activeIndex
                        ? "border-espresso shadow-paw-soft"
                        : "border-transparent opacity-70 hover:opacity-100",
                    )}
                  >
                    <CroppedImage entry={slide.entry} alt={slide.alt} sizes="72px" />
                  </button>
                ))}
              </div>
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
          isRtl={isRtl}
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
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-espresso px-5 text-sm font-bold text-cream hover:bg-espresso/90 cursor-pointer"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>{t("copyLink")}</span>
          </button>

          <a
            href={shareWhatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-success-text px-5 text-sm font-bold text-cream hover:bg-success-text/90"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t("orderWhatsApp")}</span>
          </a>
        </div>
      </Modal>
    </div>
  );
}
