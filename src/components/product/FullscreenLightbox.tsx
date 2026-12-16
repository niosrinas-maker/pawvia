"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type RefObject, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

export interface LightboxSlide {
  id: string;
  url: string;
  alt: string;
  label?: string | null;
}

interface FullscreenLightboxProps {
  open: boolean;
  onClose: () => void;
  slides: LightboxSlide[];
  initialIndex: number;
  productName: string;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
}

export default function FullscreenLightbox({
  open,
  onClose,
  slides,
  initialIndex,
  productName,
  returnFocusRef,
}: FullscreenLightboxProps) {
  const t = useTranslations("pdp");
  const tCommon = useTranslations("common");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(slides.length - 1, initialIndex)),
  );
  const [zoom, setZoom] = useState(1);
  const lastTapRef = useRef<number>(0);
  const swipeStartXRef = useRef<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const returnTarget = returnFocusRef?.current ?? null;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute("open", "true");
        }
      }
      closeBtnRef.current?.focus();
    } else if (dialog.open) {
      dialog.close();
      returnTarget?.focus();
    }

    return () => {
      if (open) {
        if (dialog.open) {
          dialog.close();
        }
        if (returnTarget) {
          requestAnimationFrame(() => returnTarget.focus());
        }
      }
    };
  }, [open, returnFocusRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && slides.length > 1) {
        setIndex((i) => (i - 1 + slides.length) % slides.length);
        setZoom(1);
      } else if (e.key === "ArrowRight" && slides.length > 1) {
        setIndex((i) => (i + 1) % slides.length);
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, slides.length]);

  if (!open || slides.length === 0) {
    return null;
  }

  const activeSlide = slides[index] ?? slides[0]!;

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0]!.clientX - e.touches[1]!.clientX;
      const dy = e.touches[0]!.clientY - e.touches[1]!.clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
    } else if (e.touches.length === 1) {
      swipeStartXRef.current = e.touches[0]!.clientX;
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0]!.clientX - e.touches[1]!.clientX;
      const dy = e.touches[0]!.clientY - e.touches[1]!.clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      pinchStartDistRef.current = dist;
      setZoom((prev) => Math.max(1, Math.min(3, Number((prev * ratio).toFixed(2)))));
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    pinchStartDistRef.current = null;
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setZoom((prev) => (prev > 1.2 ? 1 : 2));
      lastTapRef.current = 0;
      swipeStartXRef.current = null;
      return;
    }
    lastTapRef.current = now;

    if (
      zoom <= 1.05 &&
      swipeStartXRef.current !== null &&
      e.changedTouches.length === 1 &&
      slides.length > 1
    ) {
      const deltaX = e.changedTouches[0]!.clientX - swipeStartXRef.current;
      if (Math.abs(deltaX) > 48) {
        setIndex((i) =>
          deltaX < 0 ? (i + 1) % slides.length : (i - 1 + slides.length) % slides.length,
        );
      }
    }
    swipeStartXRef.current = null;
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={productName}
      data-testid="pdp-fullscreen-lightbox"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto max-h-[94dvh] w-[96vw] max-w-4xl rounded-[28px] border border-espresso/15 bg-cream p-4 shadow-paw-elevated backdrop:bg-espresso/60 backdrop:backdrop-blur-xs sm:p-6"
    >
      <div className="flex items-center justify-between gap-3 border-b border-espresso/10 pb-3">
        <div className="min-w-0 text-start">
          <h2 className="truncate font-display text-base font-bold text-espresso sm:text-lg">
            {productName}
          </h2>
          {activeSlide.label && (
            <p className="text-xs font-semibold text-blush-deep">{activeSlide.label}</p>
          )}
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label={tCommon("close")}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 focus-visible:outline-2 focus-visible:outline-blush-deep cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div
        onWheel={(e) => {
          e.preventDefault();
          setZoom((z) => Math.max(1, Math.min(3, Number((z + (e.deltaY < 0 ? 0.25 : -0.25)).toFixed(2)))));
        }}
        onDoubleClick={() => setZoom((z) => (z > 1.2 ? 1 : 2))}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative mt-4 aspect-square max-h-[65dvh] w-full overflow-hidden rounded-[22px] bg-white select-none touch-pan-y"
      >
        <div
          style={{ transform: `scale(${zoom})` }}
          className="relative h-full w-full transition-transform duration-150 ease-out motion-reduce:transition-none"
        >
          <Image
            src={activeSlide.url}
            alt={activeSlide.alt}
            fill
            sizes="(max-width: 768px) 92vw, 760px"
            className="object-contain p-2"
          />
        </div>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => {
                setIndex((i) => (i - 1 + slides.length) % slides.length);
                setZoom(1);
              }}
              aria-label={t("prevAngle")}
              className="absolute top-1/2 start-3 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIndex((i) => (i + 1) % slides.length);
                setZoom(1);
              }}
              aria-label={t("nextAngle")}
              className="absolute top-1/2 end-3 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-espresso shadow-paw-card hover:bg-peach cursor-pointer"
            >
              <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
            aria-label={t("zoomOut")}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 cursor-pointer"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[52px] text-center text-xs font-bold text-espresso" dir="ltr">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
            aria-label={t("zoomIn")}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-espresso hover:bg-rose/40 cursor-pointer"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {slides.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setIndex(idx);
                  setZoom(1);
                }}
                aria-label={s.alt}
                className={cn(
                  "relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] border-2 cursor-pointer",
                  idx === index ? "border-espresso" : "border-transparent opacity-70",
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
