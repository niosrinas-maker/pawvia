"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Rotate3d, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { useSafeReducedMotion } from "@/lib/motion";
import { getRenderTier, type RenderTier } from "@/lib/three/render-tier";
import type { ImageEntry, ProductMediaRow, ProductWithVariants } from "@/types/db";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Button } from "@/components/ui/Button";

const LazyGlbViewerCanvas = dynamic(
  () => import("@/components/three/GlbViewerCanvas"),
  { ssr: false },
);

const emptySubscribe = () => () => {};

function useClientTier(): RenderTier {
  return useSyncExternalStore<RenderTier>(
    emptySubscribe,
    () => getRenderTier(),
    () => "static",
  );
}

export interface SpinFrameItem {
  id: string;
  entry: ImageEntry;
  url: string;
  alt: string;
}

export function isProductSpin360Qualified(product: ProductWithVariants): boolean {
  const spinFrames = (product.product_media ?? []).filter((m) => m.kind === "spin_frame");
  return (
    spinFrames.length >= STORE_CONFIG.minSpinFrames ||
    Boolean(product.model_3d_url)
  );
}

export function Spin360Viewer({
  product,
  spinFrames,
  fallbackFrames,
  locale,
  active = true,
}: {
  product: ProductWithVariants;
  spinFrames: ProductMediaRow[];
  fallbackFrames: SpinFrameItem[];
  locale: AppLocale | string;
  active?: boolean;
}) {
  const t = useTranslations("pdp");
  const reducedMotion = useSafeReducedMotion();
  const tier = useClientTier();
  const isArabic = locale === "ar";
  const productName = isArabic ? product.name_ar : product.name_en;

  const hasGlb = Boolean(product.model_3d_url);
  const qualifies360 = spinFrames.length >= STORE_CONFIG.minSpinFrames;

  const sequence: SpinFrameItem[] = useMemo(() => {
    if (qualifies360) {
      return spinFrames.map((f, idx) => ({
        id: f.id,
        entry: f.url,
        url: f.url,
        alt:
          (isArabic ? f.alt_ar : f.alt_en) ||
          `${productName} 360° ${idx + 1}`,
      }));
    }
    return fallbackFrames;
  }, [qualifies360, spinFrames, fallbackFrames, isArabic, productName]);

  const [frameIndex, setFrameIndex] = useState(0);
  const [loadedCount, setLoadedCount] = useState(1);
  const [hintSeen, setHintSeen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [glbNonce, setGlbNonce] = useState(0);

  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const velocityRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Progressive frame preloading when active (frame 0 immediately, others sequentially)
  useEffect(() => {
    if (!active || hasGlb || sequence.length <= 1) return;
    let cancelled = false;
    let loaded = 1;

    const loadRest = async () => {
      for (let i = 1; i < sequence.length; i += 1) {
        if (cancelled) break;
        const item = sequence[i];
        if (!item || !item.url || isPlaceholderImageEntry(item.entry)) continue;
        await new Promise<void>((resolve) => {
          const img = new window.Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = item.url;
        });
        loaded += 1;
        if (!cancelled) {
          setLoadedCount(loaded);
        }
      }
    };

    const timer = window.setTimeout(() => {
      void loadRest();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, hasGlb, sequence]);

  // Brief one-time hint animation
  useEffect(() => {
    if (!active || reducedMotion || hintSeen || hasGlb || sequence.length <= 1) return;
    const tmr = window.setTimeout(() => {
      setFrameIndex((i) => (i + 1) % sequence.length);
      window.setTimeout(() => {
        setFrameIndex(0);
        setHintSeen(true);
      }, 280);
    }, 350);
    return () => window.clearTimeout(tmr);
  }, [active, reducedMotion, hintSeen, hasGlb, sequence.length]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Listen for glb webgl context loss cleanly on canvas children
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !hasGlb) return;
    const onLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onRestored = () => {
      setWebglLost(false);
    };
    root.addEventListener("webglcontextlost", onLost, true);
    root.addEventListener("webglcontextrestored", onRestored, true);
    return () => {
      root.removeEventListener("webglcontextlost", onLost, true);
      root.removeEventListener("webglcontextrestored", onRestored, true);
    };
  }, [hasGlb, glbNonce]);

  const stepFrame = (delta: number) => {
    if (sequence.length <= 1) return;
    setFrameIndex((prev) => (prev + delta + sequence.length) % sequence.length);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (hasGlb || sequence.length <= 1) return;
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    velocityRef.current = 0;
    setHintSeen(true);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || hasGlb || sequence.length <= 1) return;
    const dx = e.clientX - lastXRef.current;
    const threshold = Math.max(8, Math.round(220 / sequence.length));
    if (Math.abs(dx) >= threshold) {
      const steps = Math.trunc(dx / threshold);
      velocityRef.current = steps;
      stepFrame(isArabic ? -steps : steps);
      lastXRef.current = e.clientX;
    }
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (reducedMotion || Math.abs(velocityRef.current) < 1) return;

    let remaining = Math.min(4, Math.abs(velocityRef.current) * 2);
    const dir = velocityRef.current > 0 ? 1 : -1;
    const coast = () => {
      if (remaining <= 0) return;
      stepFrame(isArabic ? -dir : dir);
      remaining -= 1;
      rafRef.current = requestAnimationFrame(coast);
    };
    rafRef.current = requestAnimationFrame(coast);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (hasGlb || sequence.length <= 1) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepFrame(isArabic ? 1 : -1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepFrame(isArabic ? -1 : 1);
    }
  };

  const presets = [
    { key: "front", label: t("spinPresetFront"), ratio: 0 },
    { key: "quarter", label: t("spinPresetQuarter"), ratio: 0.15 },
    { key: "side", label: t("spinPresetSide"), ratio: 0.25 },
    { key: "back", label: t("spinPresetBack"), ratio: 0.5 },
  ];

  // GLB 3D Branch (only 1 WebGL context; lazy-loaded; frameloop="demand" + retry on context lost)
  if (hasGlb && product.model_3d_url) {
    return (
      <div
        ref={containerRef}
        data-testid="spin-3d-glb-viewer"
        className="relative aspect-[4/5] w-full overflow-hidden rounded-[24px] border border-espresso/10 bg-cream shadow-paw-card sm:aspect-square"
      >
        {webglLost || tier === "static" ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Rotate3d className="h-9 w-9 text-blush-deep" aria-hidden="true" />
            <p className="text-sm font-semibold text-espresso">{t("webglContextLost")}</p>
            {tier !== "static" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setWebglLost(false);
                  setGlbNonce((n) => n + 1);
                }}
              >
                {t("webglRetry")}
              </Button>
            )}
          </div>
        ) : (
          <LazyGlbViewerCanvas
            key={glbNonce}
            modelUrl={product.model_3d_url}
            autoRotate={Boolean(product.animation_config?.autoPlay && !reducedMotion)}
            speedMultiplier={1}
            tier={tier}
            active={active}
            onFallback={() => setWebglLost(true)}
          />
        )}
      </div>
    );
  }

  const activeItem = sequence[frameIndex % Math.max(1, sequence.length)];
  const progressPct = Math.min(
    100,
    Math.round((loadedCount / Math.max(1, sequence.length)) * 100),
  );

  return (
    <div className="space-y-3" data-testid="spin-360-viewer">
      <div
        ref={containerRef}
        tabIndex={0}
        role="region"
        aria-label={qualifies360 ? t("modeSpin360") : t("modeMultiAngle")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className="relative aspect-[4/5] w-full select-none overflow-hidden rounded-[24px] border border-espresso/10 bg-white shadow-paw-card touch-pan-y cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-blush-deep sm:aspect-square"
      >
        {activeItem && (
          <CroppedImage
            entry={activeItem.entry}
            alt={activeItem.alt}
            priority={true}
            sizes="(max-width: 1024px) 95vw, 560px"
          />
        )}

        {/* Loading progress ring when preloading 360 sequence */}
        {sequence.length > 1 && progressPct < 100 && (
          <div
            aria-label={`${progressPct}%`}
            className="pointer-events-none absolute top-3 start-3 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-espresso shadow-paw-soft"
          >
            <RotateCw className="h-3.5 w-3.5 animate-spin text-blush-deep" aria-hidden="true" />
            <span>{progressPct}%</span>
          </div>
        )}

        {sequence.length > 1 && (
          <div className="pointer-events-none absolute bottom-3 inset-x-3 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-espresso/85 px-3 py-1 text-[11px] font-semibold text-cream shadow-sm backdrop-blur-xs">
              <Rotate3d className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("spinDragHint")}</span>
            </span>
          </div>
        )}
      </div>

      {/* Angle Preset Pills */}
      {sequence.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {presets.map((preset) => {
            const targetIdx = Math.min(
              sequence.length - 1,
              Math.round(preset.ratio * sequence.length),
            );
            const activePreset = frameIndex === targetIdx;
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => setFrameIndex(targetIdx)}
                className={cn(
                  "min-h-[36px] rounded-full border px-3.5 py-1 text-xs font-bold transition-colors cursor-pointer",
                  activePreset
                    ? "border-espresso bg-espresso text-cream"
                    : "border-espresso/15 bg-white text-espresso hover:bg-peach",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
