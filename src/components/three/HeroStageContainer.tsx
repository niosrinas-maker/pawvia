"use client";

import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { ArrowRight, Rotate3d, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { resolveVariantPrices } from "@/lib/pricing";
import { getRenderTier, type RenderTier } from "@/lib/three/render-tier";
import { useShopStore } from "@/store/shop";
import type { ProductWithVariants } from "@/types/db";
import { HeroStageStatic } from "@/components/three/HeroStageStatic";
import { PawGlyph } from "@/components/ui/PawviaWordmark";

const LazyHeroStageCanvas = dynamic(() => import("@/components/three/HeroStageCanvas"), {
  ssr: false,
});

const LazyHeroSpinDialog = dynamic(() => import("@/components/three/HeroSpinDialog"), {
  ssr: false,
});

interface DeviceOrientationWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

interface HeroErrorBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

class HeroCanvasErrorBoundary extends Component<
  HeroErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const emptySubscribe = () => () => {};

function useClientRenderTier(): RenderTier {
  return useSyncExternalStore(
    emptySubscribe,
    () => getRenderTier(),
    () => "static",
  );
}

function useNeedsMotionPermission(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => {
      const doe = window.DeviceOrientationEvent as unknown as
        | DeviceOrientationWithPermission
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

export function HeroStageContainer({
  isRtl,
  locale = "en",
  featuredProduct = null,
}: {
  isRtl: boolean;
  locale?: string;
  featuredProduct?: ProductWithVariants | null;
}) {
  const t = useTranslations("hero");
  const containerRef = useRef<HTMLDivElement>(null);
  const isArabic = locale === "ar";
  const featuredVariants = featuredProduct?.product_variants ?? [];
  const featuredPriceKwd = featuredProduct
    ? featuredVariants.length > 0
      ? Math.min(
          ...featuredVariants.map(
            (v) => resolveVariantPrices(featuredProduct, v).effectivePriceKwd,
          ),
        )
      : resolveVariantPrices(featuredProduct, null).effectivePriceKwd
    : null;
  const featuredPriceLabel =
    featuredPriceKwd !== null ? formatKWD(featuredPriceKwd, locale) : null;
  const featuredName = featuredProduct
    ? isArabic
      ? featuredProduct.name_ar
      : featuredProduct.name_en
    : null;

  const tier = useClientRenderTier();
  const portalInView = useShopStore((s) => s.portalInView);
  const needsMotionPermission = useNeedsMotionPermission();
  const [idleReady, setIdleReady] = useState(false);
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [view360Open, setView360Open] = useState(false);

  const spinFrameCount = (featuredProduct?.product_media ?? []).filter(
    (m) => m.kind === "spin_frame",
  ).length;
  const qualifies360 = Boolean(
    featuredProduct &&
      (spinFrameCount >= STORE_CONFIG.minSpinFrames || featuredProduct.model_3d_url),
  );
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [staticPointerTarget, setStaticPointerTarget] = useState({ x: 0, y: 0 });
  const pointerRef = useRef({ x: 0, y: 0 });
  const keyboardRef = useRef({ x: 0, y: 0 });
  const [motionGranted, setMotionGranted] = useState(false);

  const effectiveTier: RenderTier = webglFailed ? "static" : tier;

  // Schedule WebGL mount well after idle & LCP paint so initial JS/GPU work never delays LCP
  useEffect(() => {
    if (tier === "static") return;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | undefined;
    const startTimer = window.setTimeout(() => {
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(() => setIdleReady(true), { timeout: 1200 });
      } else {
        setIdleReady(true);
      }
    }, 1500);

    return () => {
      window.clearTimeout(startTimer);
      if (idleId !== undefined) win.cancelIdleCallback?.(idleId);
    };
  }, [tier]);

  // Pause rendering when tab hidden or canvas scrolled off-screen
  useEffect(() => {
    const onVisibility = () => {
      setTabVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibility);

    const node = containerRef.current;
    let observer: IntersectionObserver | null = null;
    if (node && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setInView(entry.isIntersecting);
        },
        { threshold: 0.08 },
      );
      observer.observe(node);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  // DeviceOrientation listener when granted or supported without prompt
  useEffect(() => {
    if (needsMotionPermission && !motionGranted) return;
    if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;

    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma === null || event.beta === null) return;
      const nx = Math.max(-1, Math.min(1, event.gamma / 35));
      const ny = Math.max(-1, Math.min(1, (event.beta - 45) / 35));
      pointerRef.current = { x: nx, y: ny };
      if (effectiveTier === "static") {
        setStaticPointerTarget({ x: nx, y: ny });
      }
    };

    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [needsMotionPermission, motionGranted, effectiveTier]);

  const handleRequestMotion = async () => {
    const doe = window.DeviceOrientationEvent as unknown as
      | DeviceOrientationWithPermission
      | undefined;
    if (doe && typeof doe.requestPermission === "function") {
      try {
        const result = await doe.requestPermission();
        if (result === "granted") {
          setMotionGranted(true);
        }
      } catch {
        // Fallback to touch/pointer tilt
      }
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const next = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
    pointerRef.current = next;
    if (effectiveTier === "static" || !canvasLoaded) {
      setStaticPointerTarget(next);
    }
  };

  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
    if (effectiveTier === "static" || !canvasLoaded) {
      setStaticPointerTarget({ x: 0, y: 0 });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.14;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      keyboardRef.current = { ...keyboardRef.current, y: keyboardRef.current.y - step };
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      keyboardRef.current = { ...keyboardRef.current, y: keyboardRef.current.y + step };
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      keyboardRef.current = {
        ...keyboardRef.current,
        x: Math.max(-0.5, keyboardRef.current.x - step),
      };
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      keyboardRef.current = {
        ...keyboardRef.current,
        x: Math.min(0.5, keyboardRef.current.x + step),
      };
    }
  };

  const handleCanvasReady = useCallback(() => {
    setCanvasLoaded(true);
  }, []);

  const handleWebGLFallback = useCallback(() => {
    setCanvasLoaded(false);
    setWebglFailed(true);
  }, []);

  const showWebGL = effectiveTier !== "static" && idleReady;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label={t("stageAria")}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      data-render-tier={effectiveTier}
      className="relative h-[288px] w-full rounded-[28px] bg-[radial-gradient(circle_at_center,rgba(253,232,228,0.85)_0%,rgba(255,249,243,0)_74%)] focus-visible:outline-2 focus-visible:outline-blush-deep sm:h-[400px] lg:h-[480px]"
    >
      {/* Interactive Real Product Chip linking to PDP across all render tiers */}
      {(featuredProduct && featuredPriceLabel && featuredName) || (qualifies360 && featuredProduct) ? (
        <div className="absolute top-1.5 start-2 z-20 flex flex-wrap items-center gap-2 sm:top-3 sm:start-3">
          {featuredProduct && featuredPriceLabel && featuredName && (
            <Link
              href={`/product/${featuredProduct.slug}`}
              data-testid="hero-product-chip"
              className="inline-flex min-h-9 max-w-[260px] items-center gap-1.5 rounded-full border border-chocolate/12 bg-white/95 px-3 py-1 text-xs font-bold text-chocolate shadow-paw-card backdrop-blur-xs transition-colors hover:bg-peach sm:min-h-10 sm:max-w-xs sm:px-3.5 sm:py-1.5"
            >
              <PawGlyph className="h-3.5 w-3.5 shrink-0 text-berry" />
              <span className="truncate">
                {featuredName} · {t("fromPrice", { price: featuredPriceLabel })}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-berry rtl:rotate-180" aria-hidden="true" />
            </Link>
          )}

          {qualifies360 && featuredProduct && (
            <button
              type="button"
              onClick={() => setView360Open(true)}
              data-testid="hero-view-360-btn"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-espresso px-3 py-1 text-xs font-bold text-cream shadow-paw-card hover:bg-[#2d1a11] cursor-pointer sm:min-h-10"
            >
              <Rotate3d className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("view360Chip")}</span>
            </button>
          )}
        </div>
      ) : null}

      {view360Open && featuredProduct && (
        <LazyHeroSpinDialog
          open={view360Open}
          onClose={() => setView360Open(false)}
          product={featuredProduct}
          locale={locale}
        />
      )}

      {/* Static poster always renders immediately for instant LCP and zero CLS */}
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${
          showWebGL && canvasLoaded ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <HeroStageStatic pointerOffset={staticPointerTarget} />
      </div>

      {/* Lazy-loaded R3F stage fades in over poster when ready */}
      {showWebGL && (
        <div
          className={`absolute inset-0 transition-opacity duration-700 ${
            canvasLoaded ? "opacity-100" : "opacity-0"
          }`}
        >
          <HeroCanvasErrorBoundary onError={handleWebGLFallback}>
            <LazyHeroStageCanvas
              initialTier={effectiveTier}
              pointerRef={pointerRef}
              keyboardRef={keyboardRef}
              isRtl={isRtl}
              active={inView && tabVisible && !portalInView}
              onCanvasReady={handleCanvasReady}
              onFallback={handleWebGLFallback}
            />
          </HeroCanvasErrorBoundary>
        </div>
      )}

      {/* iOS Motion Permission Pill */}
      {needsMotionPermission && !motionGranted && (
        <button
          type="button"
          onClick={handleRequestMotion}
          className="absolute bottom-3 end-3 z-20 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-chocolate/15 bg-white/90 px-3.5 py-2 text-xs font-bold text-chocolate shadow-paw-soft backdrop-blur-xs hover:bg-peach cursor-pointer"
        >
          <Smartphone className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
          <span>{t("enableTilt")}</span>
        </button>
      )}
    </div>
  );
}
