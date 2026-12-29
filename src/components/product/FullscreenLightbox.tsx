"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { useSafeReducedMotion } from "@/lib/motion";
import {
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  LIGHTBOX_TOGGLE_ZOOM,
  LIGHTBOX_WHEEL_STEP,
  LIGHTBOX_ZOOM_STEP,
  clamp,
  clampPanOffset,
  clampPinchZoom,
  computeImageContentRect,
  computeZoomAtPoint,
  lockBodyScroll,
  resolveLightboxArrowDelta,
} from "@/lib/zoom";
import type { ImageCrop } from "@/types/db";

export interface LightboxSlide {
  id: string;
  url: string;
  highResUrl?: string;
  alt: string;
  label?: string | null;
  crop?: ImageCrop | null;
}

export interface FullscreenLightboxProps {
  open: boolean;
  onClose: () => void;
  slides: LightboxSlide[];
  initialIndex: number;
  productName: string;
  isRtl?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * Marks siblings outside `dialog` as `inert` while the modal is open and restores
 * their prior `inert` state on cleanup.
 */
function setBackgroundInert(dialog: HTMLElement): () => void {
  const restored: Array<{ el: HTMLElement; prevInert: boolean; hadAttr: boolean }> = [];
  let current: HTMLElement | null = dialog;

  while (current && current !== document.body) {
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (child === current || !(child instanceof HTMLElement)) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      restored.push({
        el: child,
        prevInert: child.inert,
        hadAttr: child.hasAttribute("inert"),
      });
      child.inert = true;
      child.setAttribute("inert", "");
    }
    current = parent;
  }

  return () => {
    for (const item of restored) {
      item.el.inert = item.prevInert;
      if (!item.hadAttr) {
        item.el.removeAttribute("inert");
      }
    }
  };
}

export default function FullscreenLightbox({
  open,
  onClose,
  slides,
  initialIndex,
  productName,
  isRtl = false,
  returnFocusRef,
}: FullscreenLightboxProps) {
  const t = useTranslations("pdp");
  const tCommon = useTranslations("common");
  const reducedMotion = useSafeReducedMotion();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(slides.length - 1, initialIndex)),
  );
  const [zoom, setZoom] = useState(LIGHTBOX_MIN_ZOOM);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  // Live state refs for gesture/wheel handlers without stale closures
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const naturalRef = useRef(naturalSize);
  const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    initialZoom: number;
    initialPanX: number;
    initialPanY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
    pointerType: string;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);
  useEffect(() => {
    naturalRef.current = naturalSize;
  }, [naturalSize]);

  const getContentBounds = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface) {
      return { containerW: 0, containerH: 0, contentW: 0, contentH: 0 };
    }
    const rect = surface.getBoundingClientRect();
    const nat = naturalRef.current;
    const content = computeImageContentRect(
      rect.width,
      rect.height,
      nat.w || rect.width,
      nat.h || rect.height,
      "contain",
    );
    return {
      containerW: rect.width,
      containerH: rect.height,
      contentW: content.width,
      contentH: content.height,
    };
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(LIGHTBOX_MIN_ZOOM);
    setPan({ x: 0, y: 0 });
  }, []);

  const goToSlide = useCallback(
    (nextIdx: number) => {
      if (slides.length === 0) return;
      const wrapped = ((nextIdx % slides.length) + slides.length) % slides.length;
      setIndex(wrapped);
      setZoom(LIGHTBOX_MIN_ZOOM);
      setPan({ x: 0, y: 0 });
      setNaturalSize({ w: 0, h: 0 });
    },
    [slides.length],
  );

  const applyZoomAt = useCallback(
    (nextZoom: number, pointX?: number, pointY?: number) => {
      const { containerW, containerH, contentW, contentH } = getContentBounds();
      if (containerW <= 0 || containerH <= 0) {
        const clamped = clamp(nextZoom, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM);
        setZoom(clamped);
        if (clamped <= LIGHTBOX_MIN_ZOOM + 0.001) setPan({ x: 0, y: 0 });
        return;
      }
      const next = computeZoomAtPoint({
        currentZoom: zoomRef.current,
        nextZoom,
        panX: panRef.current.x,
        panY: panRef.current.y,
        pointX: pointX ?? containerW / 2,
        pointY: pointY ?? containerH / 2,
        containerW,
        containerH,
        contentW,
        contentH,
      });
      setZoom(next.zoom);
      setPan({ x: next.panX, y: next.panY });
    },
    [getContentBounds],
  );

  // Modal lifecycle: showModal, inert background, body scroll lock, focus trap & return
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;

    prevFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const returnTarget = returnFocusRef?.current ?? prevFocusedRef.current;

    const unlockScroll = lockBodyScroll(document);
    const restoreInert = setBackgroundInert(dialog);

    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "true");
      }
    }
    closeBtnRef.current?.focus();

    const handleTabTrap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusables = getFocusableElements(dialog);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (!active || active === first || !dialog.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    dialog.addEventListener("keydown", handleTabTrap);

    return () => {
      dialog.removeEventListener("keydown", handleTabTrap);
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      }
      restoreInert();
      unlockScroll();
      if (returnTarget && returnTarget.isConnected) {
        returnTarget.focus();
      }
    };
  }, [open, returnFocusRef]);

  // Keyboard shortcuts: Escape resets zoom first then closes, RTL arrows, +, -, 0
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.01) {
          resetZoom();
        } else {
          onClose();
        }
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (slides.length <= 1) return;
        e.preventDefault();
        const delta = resolveLightboxArrowDelta(e.key, isRtl);
        goToSlide(index + delta);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        applyZoomAt(zoomRef.current + LIGHTBOX_ZOOM_STEP);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        applyZoomAt(zoomRef.current - LIGHTBOX_ZOOM_STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose, slides.length, isRtl, index, goToSlide, resetZoom, applyZoomAt]);

  // Native non-passive wheel listener for smooth mouse-wheel zoom without scroll bleed
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!open || !surface) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = surface.getBoundingClientRect();
      const delta = e.deltaY < 0 ? LIGHTBOX_WHEEL_STEP : -LIGHTBOX_WHEEL_STEP;
      applyZoomAt(zoomRef.current + delta, e.clientX - rect.left, e.clientY - rect.top);
    };
    surface.addEventListener("wheel", onWheel, { passive: false });
    return () => surface.removeEventListener("wheel", onWheel);
  }, [open, applyZoomAt]);

  if (!open || slides.length === 0) {
    return null;
  }

  const activeSlide = slides[index] ?? slides[0]!;
  const activeUrl = activeSlide.highResUrl ?? activeSlide.url;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const surface = surfaceRef.current;
    if (!surface) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events in unit tests
    }

    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      type: e.pointerType,
    });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      const rect = surface.getBoundingClientRect();
      pinchRef.current = {
        startDist: Math.max(1, dist),
        initialZoom: zoomRef.current,
        initialPanX: panRef.current.x,
        initialPanY: panRef.current.y,
        midX: (pts[0]!.x + pts[1]!.x) / 2 - rect.left,
        midY: (pts[0]!.y + pts[1]!.y) / 2 - rect.top,
      };
      dragRef.current = null;
      setIsDragging(true);
      return;
    }

    if (activePointersRef.current.size === 1) {
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        moved: false,
        pointerType: e.pointerType,
      };
      if (zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.01) {
        setIsDragging(true);
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    if (!surface || !activePointersRef.current.has(e.pointerId)) return;

    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      type: e.pointerType,
    });

    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      const nextZoom = clampPinchZoom(
        pinchRef.current.initialZoom,
        pinchRef.current.startDist,
        dist,
      );
      const { containerW, containerH, contentW, contentH } = getContentBounds();
      const next = computeZoomAtPoint({
        currentZoom: pinchRef.current.initialZoom,
        nextZoom,
        panX: pinchRef.current.initialPanX,
        panY: pinchRef.current.initialPanY,
        pointX: pinchRef.current.midX,
        pointY: pinchRef.current.midY,
        containerW,
        containerH,
        contentW,
        contentH,
      });
      setZoom(next.zoom);
      setPan({ x: next.panX, y: next.panY });
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }
    if (zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.01 && drag.moved) {
      const { containerW, containerH, contentW, contentH } = getContentBounds();
      const clamped = clampPanOffset(
        drag.startPanX + dx,
        drag.startPanY + dy,
        containerW,
        containerH,
        zoomRef.current,
        contentW,
        contentH,
      );
      setPan(clamped);
    }
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    const wasPinching = pinchRef.current !== null;
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) {
      if (activePointersRef.current.size === 0) setIsDragging(false);
      return;
    }
    dragRef.current = null;
    setIsDragging(false);

    if (e.type === "pointercancel" || wasPinching) return;

    const dx = e.clientX - drag.startX;
    const rect = surface?.getBoundingClientRect();
    const localX = rect ? e.clientX - rect.left : 0;
    const localY = rect ? e.clientY - rect.top : 0;

    if (!drag.moved) {
      if (drag.pointerType === "mouse") {
        // Desktop click toggles 1x <-> 2x at pointer coordinates
        const nextZoom =
          zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.05
            ? LIGHTBOX_MIN_ZOOM
            : LIGHTBOX_TOGGLE_ZOOM;
        applyZoomAt(nextZoom, localX, localY);
      } else {
        // Touch double-tap toggles 2x at tap point
        const now = Date.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          now - prev.time < 280 &&
          Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28
        ) {
          const nextZoom =
            zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.05
              ? LIGHTBOX_MIN_ZOOM
              : LIGHTBOX_TOGGLE_ZOOM;
          applyZoomAt(nextZoom, localX, localY);
          lastTapRef.current = null;
        } else {
          lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
        }
      }
      return;
    }

    // Horizontal swipe changes slides ONLY when at 1x
    if (
      drag.pointerType !== "mouse" &&
      zoomRef.current <= LIGHTBOX_MIN_ZOOM + 0.05 &&
      slides.length > 1 &&
      Math.abs(dx) > 48
    ) {
      const step = dx < 0 ? (isRtl ? -1 : 1) : isRtl ? 1 : -1;
      goToSlide(index + step);
    }
  };

  const crop = activeSlide.crop ?? null;
  const isZoomed = zoom > LIGHTBOX_MIN_ZOOM + 0.01;

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-label={productName}
      data-testid="pdp-fullscreen-lightbox"
      onCancel={(e) => {
        e.preventDefault();
        if (zoomRef.current > LIGHTBOX_MIN_ZOOM + 0.01) {
          resetZoom();
        } else {
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className={cn(
        "m-auto max-h-[94dvh] w-[96vw] max-w-5xl rounded-[28px] border border-espresso/15 bg-cream p-4 shadow-paw-elevated backdrop:bg-espresso/65 backdrop:backdrop-blur-xs sm:p-6",
        reducedMotion ? "transition-none" : "transition-opacity duration-150",
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-espresso/10 pb-3">
        <div className="flex min-w-0 items-center gap-3 text-start">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-bold text-espresso sm:text-lg">
              {productName}
            </h2>
            {activeSlide.label && (
              <p className="text-xs font-semibold text-berry">{activeSlide.label}</p>
            )}
          </div>
          <span
            data-testid="lightbox-counter"
            className="shrink-0 rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso"
          >
            {t("imageCounter", { current: index + 1, total: slides.length })}
          </span>
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label={tCommon("close")}
          data-testid="lightbox-close"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 focus-visible:outline-2 focus-visible:outline-blush-deep cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Zoom Surface */}
      <div className="relative mt-4">
        <div
          ref={surfaceRef}
          data-testid="lightbox-surface"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          className={cn(
            "pdp-lightbox-surface relative aspect-square max-h-[62dvh] w-full overflow-hidden rounded-[22px] bg-white select-none",
            isZoomed
              ? isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-zoom-in",
          )}
        >
          <div
            data-testid="lightbox-stage"
            data-zoom={zoom.toFixed(2)}
            style={
              {
                "--lb-pan-x": `${pan.x}px`,
                "--lb-pan-y": `${pan.y}px`,
                "--lb-scale": `${zoom}`,
              } as React.CSSProperties
            }
            className={cn(
              "pdp-lightbox-stage relative flex h-full w-full items-center justify-center",
              isDragging || reducedMotion
                ? "transition-none"
                : "transition-transform duration-150 ease-out",
            )}
          >
            {crop ? (
              <div dir="ltr" className="relative h-full w-full overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeUrl}
                  alt={activeSlide.alt}
                  draggable={false}
                  loading="eager"
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    setNaturalSize({
                      w: img.naturalWidth * Math.max(0.05, Math.min(1, crop.w)),
                      h: img.naturalHeight * Math.max(0.05, Math.min(1, crop.h)),
                    });
                  }}
                  style={{
                    position: "absolute",
                    width: `${(100 / Math.max(0.05, Math.min(1, crop.w))).toFixed(3)}%`,
                    height: `${(100 / Math.max(0.05, Math.min(1, crop.h))).toFixed(3)}%`,
                    left: `${(-(crop.x / Math.max(0.05, Math.min(1, crop.w))) * 100).toFixed(3)}%`,
                    top: `${(-(crop.y / Math.max(0.05, Math.min(1, crop.h))) * 100).toFixed(3)}%`,
                    maxWidth: "none",
                    objectFit: "cover",
                  }}
                />
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={activeUrl}
                alt={activeSlide.alt}
                draggable={false}
                loading="eager"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                }}
                className="h-full w-full object-contain p-2 pointer-events-none"
              />
            )}
          </div>
        </div>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goToSlide(index - 1)}
              aria-label={t("prevImage")}
              data-testid="lightbox-prev"
              className="absolute top-1/2 start-3 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goToSlide(index + 1)}
              aria-label={t("nextImage")}
              data-testid="lightbox-next"
              className="absolute top-1/2 end-3 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
            >
              <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* Footer controls: Zoom controls + Thumbnails */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyZoomAt(zoom - LIGHTBOX_ZOOM_STEP)}
            disabled={zoom <= LIGHTBOX_MIN_ZOOM + 0.01}
            aria-label={t("zoomOut")}
            data-testid="lightbox-zoom-out"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[52px] text-center text-xs font-bold text-espresso" dir="ltr">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => applyZoomAt(zoom + LIGHTBOX_ZOOM_STEP)}
            disabled={zoom >= LIGHTBOX_MAX_ZOOM - 0.01}
            aria-label={t("zoomIn")}
            data-testid="lightbox-zoom-in"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            disabled={!isZoomed}
            aria-label={t("resetZoom")}
            data-testid="lightbox-zoom-reset"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {slides.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goToSlide(idx)}
                aria-label={s.alt}
                aria-current={idx === index ? "true" : undefined}
                data-testid={`lightbox-thumb-${idx}`}
                className={cn(
                  "relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] border-2 cursor-pointer",
                  idx === index ? "border-espresso" : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                <Image src={s.url} alt={s.alt} fill sizes="48px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
