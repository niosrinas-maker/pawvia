"use client";

import dynamic from "next/dynamic";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { motion } from "framer-motion";
import { useSafeReducedMotion } from "@/lib/motion";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Heart,
  RotateCw,
  Smartphone,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import { getRenderTier, type RenderTier } from "@/lib/three/render-tier";
import type {
  ImageEntry,
  ProductAnimationConfig,
  ProductWithVariants,
  StageTheme,
} from "@/types/db";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { PawGlyph } from "@/components/ui/PawviaWordmark";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";

const LazySparkleAuraCanvas = dynamic(
  () => import("@/components/three/SparkleAuraCanvas"),
  { ssr: false },
);

const LazyGlbViewerCanvas = dynamic(
  () => import("@/components/three/GlbViewerCanvas"),
  { ssr: false },
);

export type ShowcaseViewMode = "flat_lay" | "lifestyle" | "interactive_3d";

export interface ShowcasePreviewOptions {
  forceTier?: RenderTier;
  onOpenZoom?: (entry: ImageEntry) => void;
}

export interface ProductShowcaseProps {
  product: ProductWithVariants;
  config?: ProductAnimationConfig;
  mode: ShowcaseViewMode;
  previewOptions?: ShowcasePreviewOptions;
  locale: AppLocale | string;
}

const emptySubscribe = () => () => {};

function useClientTier(forced?: RenderTier): RenderTier {
  const detected = useSyncExternalStore<RenderTier>(
    emptySubscribe,
    () => getRenderTier(),
    () => "static",
  );
  return forced ?? detected;
}

function useNeedsMotionPermission(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => {
      const doe = window.DeviceOrientationEvent as unknown as
        | { requestPermission?: () => Promise<"granted" | "denied"> }
        | undefined;
      const hasRequestPermission = Boolean(doe && typeof doe.requestPermission === "function");
      const isIos =
        /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      return hasRequestPermission && isIos;
    },
    () => false,
  );
}

const STAGE_CLASSES: Record<StageTheme, string> = {
  warm_cream:
    "bg-[radial-gradient(circle_at_center,rgba(253,232,228,0.95)_0%,#FFF9F3_72%)]",
  soft_pink: "bg-gradient-to-br from-[#FDE8E4] via-[#FAD7DF] to-[#F299A9]/45",
  minimal_white: "bg-gradient-to-b from-white via-[#FAFAFC] to-[#ECEEEF]",
};

const SPEED_MAP = {
  slow: 0.6,
  medium: 1.0,
  fast: 1.6,
} as const;

export function hasFlatLayMode(product: ProductWithVariants): boolean {
  if (product.tags.includes("on-pet-only")) return false;
  return Boolean(
    product.images.main || product.images.front || product.images.side || product.images.back,
  );
}

export function hasLifestyleMode(product: ProductWithVariants): boolean {
  return Boolean(product.images.lifestyle && product.images.lifestyle.length > 0);
}

export function getAvailableShowcaseModes(product: ProductWithVariants): ShowcaseViewMode[] {
  const modes: ShowcaseViewMode[] = [];
  if (hasFlatLayMode(product)) modes.push("flat_lay");
  if (hasLifestyleMode(product)) modes.push("lifestyle");
  if (product.animation_config) modes.push("interactive_3d");
  return modes.length > 0 ? modes : ["flat_lay"];
}

export function getDefaultShowcaseMode(product: ProductWithVariants): ShowcaseViewMode {
  if (product.animation_config) return "interactive_3d";
  if (hasFlatLayMode(product)) return "flat_lay";
  if (hasLifestyleMode(product)) return "lifestyle";
  return "flat_lay";
}

function buildTurntableFrames(product: ProductWithVariants): ImageEntry[] {
  const raw: ImageEntry[] = [];
  if (product.images.front) raw.push(product.images.front);
  else if (product.images.main && !isPlaceholderImageEntry(product.images.main)) {
    raw.push(product.images.main);
  }
  if (product.images.side) raw.push(product.images.side);
  if (product.images.back) raw.push(product.images.back);
  // Mirrored return when 3 distinct angles exist for smoother 360 loop feel
  if (raw.length === 3 && product.images.side) {
    raw.push(product.images.side);
  }
  if (raw.length === 0) {
    raw.push(product.images.main);
  }
  return raw;
}

function buildGalleryEntries(
  product: ProductWithVariants,
  mode: ShowcaseViewMode,
): ImageEntry[] {
  if (mode === "lifestyle") {
    const ls = product.images.lifestyle ?? [];
    return ls.length > 0 ? ls : [product.images.main];
  }

  const list: ImageEntry[] = [];
  if (product.images.main) list.push(product.images.main);
  if (product.images.front) list.push(product.images.front);
  if (product.images.side) list.push(product.images.side);
  if (product.images.back) list.push(product.images.back);
  return list.length > 0 ? list : [product.images.main];
}

export const ProductShowcase = memo(function ProductShowcase(props: ProductShowcaseProps) {
  return (
    <ProductShowcaseInner
      key={`${props.product.id}-${props.mode}`}
      {...props}
    />
  );
});

function ProductShowcaseInner({
  product,
  config,
  mode,
  previewOptions,
  locale,
}: ProductShowcaseProps) {
  const t = useTranslations("pdp");
  const tCommon = useTranslations("common");
  const reduced = useSafeReducedMotion();
  const tier = useClientTier(previewOptions?.forceTier);
  const needsMotionPermission = useNeedsMotionPermission();
  const stageRef = useRef<HTMLDivElement>(null);

  const animConfig = config ?? product.animation_config;
  const speedMultiplier = SPEED_MAP[animConfig.speed] ?? 1.0;
  const intensityRatio = Math.max(0, Math.min(1, (animConfig.intensity ?? 60) / 100));
  const autoPlay = Boolean(animConfig.autoPlay && !reduced);

  const isArabic = locale === "ar";
  const productName = isArabic ? product.name_ar : product.name_en;
  const hasPlaceholder = isPlaceholderImageEntry(product.images.main);

  // Gallery & Turntable state
  const galleryEntries = useMemo(() => buildGalleryEntries(product, mode), [product, mode]);
  const turntableFrames = useMemo(() => buildTurntableFrames(product), [product]);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [turntableIndex, setTurntableIndex] = useState(0);
  const [turntableYaw, setTurntableYaw] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef(0);

  // Tilt & Flip states
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [flipped, setFlipped] = useState(false);
  const [userInteracted, setUserInteracted] = useState(false);

  // Visibility & Idle mount for R3F presets
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [idleReady, setIdleReady] = useState(false);
  const [glbFallback, setGlbFallback] = useState(false);
  const [motionEnabled, setMotionEnabled] = useState(false);

  // Lightbox Zoom state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  useEffect(() => {
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);

    const node = stageRef.current;
    let observer: IntersectionObserver | null = null;
    if (node && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const first = entries[0];
          if (first) setInView(first.isIntersecting);
        },
        { threshold: 0.1 },
      );
      observer.observe(node);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (tier === "static") return;
    const timer = window.setTimeout(() => setIdleReady(true), 90);
    return () => window.clearTimeout(timer);
  }, [tier]);

  // Turntable autoPlay rotation
  useEffect(() => {
    if (mode !== "interactive_3d" || animConfig.preset !== "turntable") return;
    if (!autoPlay || isDragging || turntableFrames.length <= 1) return;

    const intervalMs = Math.round(1800 / speedMultiplier);
    const id = window.setInterval(() => {
      setTurntableIndex((prev) => (prev + 1) % turntableFrames.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [mode, animConfig.preset, autoPlay, isDragging, speedMultiplier, turntableFrames.length]);

  // Flip-reveal autoPlay timer
  useEffect(() => {
    if (mode !== "interactive_3d" || animConfig.preset !== "flip_reveal") return;
    if (!autoPlay) return;
    const intervalMs = Math.round(2800 / speedMultiplier);
    const id = window.setInterval(() => {
      setFlipped((prev) => !prev);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [mode, animConfig.preset, autoPlay, speedMultiplier]);

  // DeviceOrientation tilt on mobile when enabled
  useEffect(() => {
    if (!motionEnabled || typeof window === "undefined") return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      const nx = Math.max(-1, Math.min(1, e.gamma / 32));
      const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 32));
      setTilt({ x: nx, y: ny });
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [motionEnabled]);

  const activeEntry = galleryEntries[galleryIndex] ?? galleryEntries[0] ?? product.images.main;
  const frontFlipEntry = product.images.front ?? product.images.main;
  const backFlipEntry =
    product.images.lifestyle?.[0] ?? product.images.back ?? product.images.main;

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;

    if (animConfig.preset === "tilt_parallax") {
      setUserInteracted(true);
      setTilt({ x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) });
    }

    if (animConfig.preset === "turntable" && isDragging) {
      const dx = e.clientX - dragStartX.current;
      setTurntableYaw(Math.max(-25, Math.min(25, dx * 0.25)));
      if (Math.abs(dx) > 48 && turntableFrames.length > 1) {
        dragStartX.current = e.clientX;
        const step = dx > 0 ? 1 : -1;
        setTurntableIndex(
          (prev) => (prev + step + turntableFrames.length) % turntableFrames.length,
        );
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (mode !== "interactive_3d") return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      if (animConfig.preset === "turntable" && turntableFrames.length > 1) {
        setTurntableIndex((prev) => (prev + dir + turntableFrames.length) % turntableFrames.length);
      } else if (animConfig.preset === "flip_reveal") {
        setFlipped((prev) => !prev);
      } else if (animConfig.preset === "tilt_parallax") {
        setTilt((prev) => ({ ...prev, x: Math.max(-1, Math.min(1, prev.x + dir * 0.35)) }));
      }
    }
  };

  const openLightbox = () => {
    const entryToZoom =
      mode === "interactive_3d" && animConfig.preset === "turntable"
        ? (turntableFrames[turntableIndex] ?? activeEntry)
        : activeEntry;
    if (previewOptions?.onOpenZoom) {
      previewOptions.onOpenZoom(entryToZoom);
    }
    setZoomScale(1);
    setLightboxOpen(true);
  };

  const renderCardVisual = (
    entry: ImageEntry,
    label: string,
    isPriority = false,
    sizes = "(max-width: 768px) 86vw, 340px",
    imgClassName = "object-contain p-2",
  ) => {
    if (isPlaceholderImageEntry(entry)) {
      return <ProductPlaceholder category={product.category} label={label} />;
    }
    return (
      <CroppedImage
        entry={entry}
        alt={label}
        priority={isPriority}
        fetchPriority={isPriority ? "high" : undefined}
        sizes={sizes}
        imgClassName={imgClassName}
      />
    );
  };

  // Render Preset Content inside Interactive 3D Mode
  const renderInteractivePreset = () => {
    const preset = animConfig.preset;

    // 6. glb_viewer
    if (preset === "glb_viewer") {
      const canShowGlb =
        Boolean(product.model_3d_url) && !glbFallback && tier !== "static" && idleReady;

      if (canShowGlb && product.model_3d_url) {
        return (
          <div className="relative h-full w-full">
            <LazyGlbViewerCanvas
              modelUrl={product.model_3d_url}
              autoRotate={autoPlay}
              speedMultiplier={speedMultiplier}
              tier={tier}
              active={inView && tabVisible}
              onFallback={() => setGlbFallback(true)}
            />
          </div>
        );
      }

      // Friendly fallback to On-Pet gallery (or main visual) when model_3d_url is absent or errored
      const fallbackEntry = product.images.lifestyle?.[0] ?? product.images.main;
      return (
        <div className="relative flex h-full w-full flex-col items-center justify-center p-6">
          <div className="relative h-64 w-64 overflow-hidden rounded-[24px] border-2 border-white bg-white shadow-paw-elevated sm:h-80 sm:w-80">
            {renderCardVisual(fallbackEntry, productName)}
          </div>
          <p className="mt-3 rounded-full bg-white/90 px-4 py-1.5 text-xs font-semibold text-chocolate-soft shadow-paw-soft">
            {t("glbFallbackNote")}
          </p>
        </div>
      );
    }

    // 2. turntable (honest pseudo-3D angle spin)
    if (preset === "turntable") {
      const currentFrame = turntableFrames[turntableIndex] ?? product.images.main;
      return (
        <div
          className="relative flex h-full w-full flex-col items-center justify-center p-6 select-none cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            setIsDragging(true);
            dragStartX.current = e.clientX;
          }}
          onPointerUp={() => {
            setIsDragging(false);
            setTurntableYaw(0);
          }}
          onPointerCancel={() => {
            setIsDragging(false);
            setTurntableYaw(0);
          }}
        >
          <div
            style={{
              perspective: "900px",
            }}
            className="relative flex items-center justify-center"
          >
            <motion.div
              key={turntableIndex}
              initial={false}
              animate={{
                opacity: 1,
                scale: 1,
                rotateY: turntableYaw * intensityRatio,
              }}
              transition={{ duration: reduced ? 0 : 0.35 / speedMultiplier }}
              className="relative h-68 w-68 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated sm:h-84 sm:w-84"
            >
              {renderCardVisual(currentFrame, productName, true)}
            </motion.div>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-chocolate shadow-paw-soft">
            <RotateCw className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
            <span>{t("turntableHint")}</span>
            {turntableFrames.length > 1 && (
              <span className="text-chocolate-soft">
                ({turntableIndex + 1}/{turntableFrames.length})
              </span>
            )}
          </div>
        </div>
      );
    }

    // 3. tilt_parallax
    if (preset === "tilt_parallax") {
      const maxDeg = 14 * intensityRatio;
      const shouldTilt = autoPlay || userInteracted;
      const rx = shouldTilt && !reduced ? -tilt.y * maxDeg : 0;
      const ry = shouldTilt && !reduced ? tilt.x * maxDeg : 0;
      const sheenX = 50 + tilt.x * 32;
      const sheenY = 50 + tilt.y * 32;

      return (
        <div
          className="relative flex h-full w-full items-center justify-center p-6"
          style={{ perspective: "960px" }}
        >
          {/* Parallax soft shadow */}
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(${-tilt.x * 16}px, ${18 - tilt.y * 10}px, 0)`,
            }}
            className="absolute h-64 w-64 rounded-full bg-chocolate/12 blur-2xl transition-transform duration-150 sm:h-76 sm:w-76"
          />

          <motion.div
            animate={{ rotateX: rx, rotateY: ry }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            className="relative h-68 w-68 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated sm:h-84 sm:w-84"
          >
            {renderCardVisual(product.images.main, productName, true)}
            {/* Specular pointer sheen */}
            <div
              aria-hidden="true"
              style={{
                background: `radial-gradient(circle at ${sheenX}% ${sheenY}%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%)`,
              }}
              className="pointer-events-none absolute inset-0"
            />
          </motion.div>

          {needsMotionPermission && !motionEnabled && (
            <button
              type="button"
              onClick={async () => {
                const doe = window.DeviceOrientationEvent as unknown as {
                  requestPermission?: () => Promise<"granted" | "denied">;
                };
                if (doe && typeof doe.requestPermission === "function") {
                  try {
                    const res = await doe.requestPermission();
                    if (res === "granted") setMotionEnabled(true);
                  } catch {
                    // touch fallback stays active
                  }
                }
              }}
              className="absolute bottom-3 start-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-bold text-chocolate shadow-paw-soft hover:bg-peach cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
              <span>{t("tiltHint")}</span>
            </button>
          )}
        </div>
      );
    }

    // 4. flip_reveal
    if (preset === "flip_reveal") {
      return (
        <div
          className="relative flex h-full w-full flex-col items-center justify-center p-6"
          style={{ perspective: "1000px" }}
        >
          <button
            type="button"
            onClick={() => setFlipped((prev) => !prev)}
            aria-label={t("flipHint")}
            className="relative h-68 w-68 cursor-pointer sm:h-84 sm:w-84"
            style={{ transformStyle: "preserve-3d" }}
          >
            <motion.div
              animate={{ rotateY: flipped ? 180 : 0 }}
              transition={{ duration: reduced ? 0 : 0.65 / speedMultiplier, ease: "easeInOut" }}
              className="relative h-full w-full"
              style={{ transformStyle: "preserve-3d" }}
            >
              <div
                className="absolute inset-0 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated"
                style={{ backfaceVisibility: "hidden" }}
              >
                {renderCardVisual(frontFlipEntry, productName, true)}
              </div>

              <div
                className="absolute inset-0 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated"
                style={{
                  backfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                }}
              >
                {renderCardVisual(backFlipEntry, productName, false)}
              </div>
            </motion.div>
          </button>

          <span className="mt-4 rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-chocolate shadow-paw-soft">
            {flipped ? t("flipBackLabel") : t("flipFrontLabel")} · {t("flipHint")}
          </span>
        </div>
      );
    }

    // 5. sparkle_aura
    if (preset === "sparkle_aura") {
      const particleCount = Math.round(8 + intensityRatio * 52);
      const floatAmp = 8 * intensityRatio;
      const dur = 3.6 / speedMultiplier;

      return (
        <div className="relative flex h-full w-full items-center justify-center p-6">
          {/* R3F Points layer on high/medium; CSS sparkles on static */}
          {tier !== "static" && idleReady ? (
            <div className="pointer-events-none absolute inset-0">
              <LazySparkleAuraCanvas
                count={particleCount}
                speedMultiplier={speedMultiplier}
                autoPlay={autoPlay}
                tier={tier}
                active={inView && tabVisible}
              />
            </div>
          ) : (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {Array.from({ length: Math.min(12, particleCount) }).map((_, idx) => (
                <motion.span
                  key={idx}
                  animate={
                    autoPlay
                      ? { y: [-6, 6, -6], opacity: [0.45, 0.95, 0.45] }
                      : undefined
                  }
                  transition={{
                    duration: dur + (idx % 3) * 0.4,
                    repeat: Infinity,
                    delay: idx * 0.2,
                  }}
                  style={{
                    top: `${12 + ((idx * 23) % 72)}%`,
                    left: `${10 + ((idx * 31) % 78)}%`,
                  }}
                  className="absolute text-blush-deep"
                >
                  {idx % 3 === 0 ? (
                    <PawGlyph className="h-4 w-4 text-blush" />
                  ) : idx % 3 === 1 ? (
                    <Heart className="h-3.5 w-3.5 fill-blush-deep" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-warning" />
                  )}
                </motion.span>
              ))}
            </div>
          )}

          <motion.div
            animate={
              autoPlay
                ? { y: [-floatAmp, floatAmp, -floatAmp] }
                : undefined
            }
            transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }}
            className="relative z-10 h-68 w-68 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated sm:h-84 sm:w-84"
          >
            {renderCardVisual(product.images.main, productName, true)}
          </motion.div>
        </div>
      );
    }

    // 1. levitation (default)
    const floatAmp = 10 * intensityRatio;
    const dur = 3.8 / speedMultiplier;

    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center p-6">
        <motion.div
          animate={
            autoPlay
              ? { y: [-floatAmp, floatAmp, -floatAmp], rotate: [-1.2, 1.2, -1.2] }
              : undefined
          }
          transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }}
          className="relative z-10 h-68 w-68 overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-paw-elevated sm:h-84 sm:w-84"
        >
          {renderCardVisual(product.images.main, productName, true)}
        </motion.div>

        {/* Contact shadow scaling inversely with height */}
        <motion.div
          aria-hidden="true"
          animate={
            autoPlay
              ? { scale: [0.9, 1.06, 0.9], opacity: [0.18, 0.3, 0.18] }
              : undefined
          }
          transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }}
          className="mt-4 h-4 w-44 rounded-full bg-chocolate/25 blur-sm"
        />
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div
        ref={stageRef}
        tabIndex={0}
        role="region"
        aria-label={productName}
        data-preset={animConfig.preset}
        data-render-tier={tier}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          setTilt({ x: 0, y: 0 });
          setIsDragging(false);
          setTurntableYaw(0);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative aspect-square w-full overflow-hidden rounded-[28px] border border-chocolate/10 shadow-paw-card focus-visible:outline-2 focus-visible:outline-blush-deep",
          STAGE_CLASSES[animConfig.stage] ?? STAGE_CLASSES.warm_cream,
        )}
      >
        {mode === "interactive_3d" ? (
          renderInteractivePreset()
        ) : (
          <div className="group relative h-full w-full p-4">
            <div className="relative h-full w-full overflow-hidden rounded-[22px] bg-white shadow-paw-soft">
              {renderCardVisual(activeEntry, productName, true)}
            </div>
            {galleryEntries.length > 1 && (
              <>
                <button
                  type="button"
                  data-testid="showcase-prev"
                  aria-label={t("prevAngle")}
                  onClick={() =>
                    setGalleryIndex(
                      (prev) => (prev - 1 + galleryEntries.length) % galleryEntries.length,
                    )
                  }
                  className="absolute top-1/2 start-6 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-chocolate shadow-paw-card hover:bg-peach cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="showcase-next"
                  aria-label={t("nextAngle")}
                  onClick={() =>
                    setGalleryIndex((prev) => (prev + 1) % galleryEntries.length)
                  }
                  className="absolute top-1/2 end-6 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-chocolate shadow-paw-card hover:bg-peach cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Fullscreen / Zoom Trigger */}
        {!hasPlaceholder && (
          <button
            type="button"
            onClick={openLightbox}
            aria-label={t("zoomAria")}
            className="absolute top-3 end-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-chocolate shadow-paw-soft backdrop-blur-xs hover:bg-peach cursor-pointer"
          >
            <Expand className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Swipeable Thumbnail Strip */}
      {galleryEntries.length > 1 && mode !== "interactive_3d" && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          {galleryEntries.map((entry, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setGalleryIndex(idx)}
              aria-label={isArabic ? `${productName} - عرض ${idx + 1}` : `${productName} view ${idx + 1}`}
              className={cn(
                "relative h-18 w-18 shrink-0 overflow-hidden rounded-[14px] border-2 bg-white transition-all cursor-pointer",
                galleryIndex === idx
                  ? "border-chocolate shadow-paw-soft"
                  : "border-transparent opacity-75 hover:opacity-100",
              )}
            >
              {renderCardVisual(
                entry,
                isArabic ? `${productName} - عرض ${idx + 1}` : `${productName} view ${idx + 1}`,
                false,
                "72px",
              )}
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal with Wheel Zoom */}
      <Modal
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        title={productName}
        closeLabel={tCommon("close")}
      >
        <div className="space-y-4">
          <div
            onWheel={(e) => {
              e.preventDefault();
              setZoomScale((prev) =>
                Math.max(1, Math.min(3, prev + (e.deltaY < 0 ? 0.25 : -0.25))),
              );
            }}
            className="relative aspect-square w-full overflow-hidden rounded-[20px] bg-peach/40"
          >
            <div
              style={{ transform: `scale(${zoomScale})` }}
              className="h-full w-full transition-transform duration-150"
            >
              {renderCardVisual(
                activeEntry,
                isArabic ? `${productName} - صورة مكبرة` : `${productName} zoomed view`,
                false,
                "(max-width: 768px) 95vw, 500px",
              )}
            </div>
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setZoomScale((s) => Math.max(1, s - 0.5))}
              aria-label={t("zoomOut")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-xs font-bold text-chocolate">{Math.round(zoomScale * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoomScale((s) => Math.min(3, s + 0.5))}
              aria-label={t("zoomIn")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
