"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { useSafeReducedMotion } from "@/lib/motion";
import type { PetTipRow } from "@/types/db";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";

interface PetTipsSliderProps {
  tips: PetTipRow[];
  locale: AppLocale | string;
  /** Disabled (0) by default per spec; optional slow autoplay interval in ms. */
  autoPlayMs?: number;
}

export function PetTipsSlider({ tips, locale, autoPlayMs = 0 }: PetTipsSliderProps) {
  const t = useTranslations("home");
  const isArabic = locale === "ar";
  const reducedMotion = useSafeReducedMotion();

  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  // IntersectionObserver drives active pagination dots cleanly in both LTR and RTL
  useEffect(() => {
    const root = trackRef.current;
    if (!root || tips.length === 0) return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const rawIdx = (entry.target as HTMLElement).dataset.tipIndex;
          const idx = rawIdx ? Number(rawIdx) : -1;
          if (idx >= 0) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let bestIdx = 0;
        let bestRatio = -1;
        for (const [idx, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        }
        if (bestRatio > 0.25) {
          setActiveIndex(bestIdx);
        }
      },
      {
        root,
        threshold: [0.25, 0.6, 0.9],
      },
    );

    for (const slide of slideRefs.current) {
      if (slide) observer.observe(slide);
    }

    return () => observer.disconnect();
  }, [tips]);

  const scrollToSlide = (targetIndex: number) => {
    const safeIdx = Math.max(0, Math.min(tips.length - 1, targetIndex));
    const el = slideRefs.current[safeIdx];
    if (!el) return;
    el.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "nearest",
      inline: "start",
    });
    setActiveIndex(safeIdx);
  };

  // Optional slow autoplay (off by default; respects reduced motion & pauses on hover/focus)
  useEffect(() => {
    if (!autoPlayMs || autoPlayMs <= 0 || reducedMotion || paused || tips.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      const next = (activeIndex + 1) % tips.length;
      const el = slideRefs.current[next];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
      }
    }, autoPlayMs);
    return () => window.clearInterval(timer);
  }, [autoPlayMs, reducedMotion, paused, activeIndex, tips.length]);

  if (tips.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="pet-tips-heading"
      data-testid="pet-tips-slider"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="text-start">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso">
            <Sparkles className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
            <span>{t("tipsTitle")}</span>
          </div>
          <h2
            id="pet-tips-heading"
            className="mt-2 font-display text-2xl font-bold text-espresso sm:text-3xl"
          >
            {t("tipsTitle")}
          </h2>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
            {t("tipsSubtitle")}
          </p>
        </div>

        {/* Arrow controls (44px touch targets; chevrons flip naturally in RTL) */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => scrollToSlide((activeIndex - 1 + tips.length) % tips.length)}
            aria-label={t("tipsPrev")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso/15 bg-white text-espresso shadow-paw-soft transition-colors hover:bg-peach focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToSlide((activeIndex + 1) % tips.length)}
            aria-label={t("tipsNext")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-espresso/15 bg-white text-espresso shadow-paw-soft transition-colors hover:bg-peach focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep cursor-pointer"
          >
            <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scroll-snap track */}
      <div
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={t("tipsTitle")}
        tabIndex={0}
        onKeyDown={(e) => {
          const isPrev = isArabic ? e.key === "ArrowRight" : e.key === "ArrowLeft";
          const isNext = isArabic ? e.key === "ArrowLeft" : e.key === "ArrowRight";
          if (isPrev) {
            e.preventDefault();
            scrollToSlide((activeIndex - 1 + tips.length) % tips.length);
          } else if (isNext) {
            e.preventDefault();
            scrollToSlide((activeIndex + 1) % tips.length);
          }
        }}
        className="mt-7 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 no-scrollbar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep"
      >
        {tips.map((tip, idx) => {
          const title = isArabic ? tip.title_ar : tip.title_en;
          const body = isArabic ? tip.body_ar : tip.body_en;
          const ctaLabel = isArabic ? tip.cta_label_ar : tip.cta_label_en;

          return (
            <article
              key={tip.id}
              ref={(el) => {
                slideRefs.current[idx] = el;
              }}
              data-tip-index={idx}
              className="flex w-[84%] shrink-0 snap-start flex-col overflow-hidden rounded-[24px] border border-espresso/10 bg-white shadow-paw-card sm:w-[48%] lg:w-[32%]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-peach/50">
                {tip.image_url ? (
                  <Image
                    src={tip.image_url}
                    alt={title}
                    fill
                    loading="lazy"
                    sizes="(max-width: 640px) 84vw, (max-width: 1024px) 48vw, 33vw"
                    className="object-cover"
                  />
                ) : (
                  <ProductPlaceholder category="accessories" label={title} />
                )}
              </div>

              <div className="flex flex-1 flex-col p-5 text-start">
                <h3 className="font-display text-lg font-bold leading-snug text-espresso">
                  {title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-chocolate-soft">
                  {body}
                </p>

                <Link
                  href={tip.cta_href}
                  className="mt-4 inline-flex min-h-[44px] w-fit items-center gap-1.5 text-sm font-bold text-blush-deep hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {/* IntersectionObserver-driven pagination dots */}
      <div className="mt-4 flex items-center justify-center gap-2" role="tablist" aria-label={t("tipsTitle")}>
        {tips.map((tip, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={tip.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={t("tipsDotAria", { index: idx + 1 })}
              onClick={() => scrollToSlide(idx)}
              className={cn(
                "flex h-11 min-w-[28px] items-center justify-center px-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep",
              )}
            >
              <span
                className={cn(
                  "block h-2.5 rounded-full transition-all duration-200 motion-reduce:transition-none",
                  active ? "w-7 bg-espresso" : "w-2.5 bg-espresso/25 hover:bg-espresso/45",
                )}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
