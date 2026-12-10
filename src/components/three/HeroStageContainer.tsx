"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { getRenderTier, type RenderTier } from "@/lib/three/render-tier";
import { HeroStageStatic } from "@/components/three/HeroStageStatic";

const LazyHeroStageCanvas = dynamic(() => import("@/components/three/HeroStageCanvas"), {
  ssr: false,
});

interface DeviceOrientationWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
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
      return Boolean(doe && typeof doe.requestPermission === "function");
    },
    () => false,
  );
}

export function HeroStageContainer({ isRtl }: { isRtl: boolean }) {
  const t = useTranslations("hero");
  const containerRef = useRef<HTMLDivElement>(null);

  const tier = useClientRenderTier();
  const needsMotionPermission = useNeedsMotionPermission();
  const [idleReady, setIdleReady] = useState(false);
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [pointerTarget, setPointerTarget] = useState({ x: 0, y: 0 });
  const [keyboardRotation, setKeyboardRotation] = useState({ x: 0, y: 0 });
  const [motionGranted, setMotionGranted] = useState(false);

  // Schedule WebGL mount after browser idle
  useEffect(() => {
    if (tier === "static") return;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(() => setIdleReady(true), { timeout: 600 });
      return () => win.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(() => setIdleReady(true), 120);
    return () => window.clearTimeout(timer);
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
      setPointerTarget({ x: nx, y: ny });
    };

    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [needsMotionPermission, motionGranted]);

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
    setPointerTarget({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    });
  };

  const handlePointerLeave = () => {
    setPointerTarget({ x: 0, y: 0 });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.14;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setKeyboardRotation((prev) => ({ ...prev, y: prev.y - step }));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setKeyboardRotation((prev) => ({ ...prev, y: prev.y + step }));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setKeyboardRotation((prev) => ({
        ...prev,
        x: Math.max(-0.5, prev.x - step),
      }));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setKeyboardRotation((prev) => ({
        ...prev,
        x: Math.min(0.5, prev.x + step),
      }));
    }
  };

  const handleCanvasReady = useCallback(() => {
    setCanvasLoaded(true);
  }, []);

  const showWebGL = tier !== "static" && idleReady;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label={t("stageAria")}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      data-render-tier={tier}
      className="relative h-[340px] w-full rounded-[28px] bg-[radial-gradient(circle_at_center,rgba(253,232,228,0.85)_0%,rgba(255,249,243,0)_74%)] focus-visible:outline-2 focus-visible:outline-blush-deep sm:h-[420px] lg:h-[480px]"
    >
      {/* Static poster always renders immediately for instant LCP and zero CLS */}
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${
          showWebGL && canvasLoaded ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <HeroStageStatic pointerOffset={pointerTarget} />
      </div>

      {/* Lazy-loaded R3F stage fades in over poster when ready */}
      {showWebGL && (
        <div
          className={`absolute inset-0 transition-opacity duration-700 ${
            canvasLoaded ? "opacity-100" : "opacity-0"
          }`}
        >
          <LazyHeroStageCanvas
            initialTier={tier}
            pointerTarget={pointerTarget}
            keyboardRotation={keyboardRotation}
            isRtl={isRtl}
            active={inView && tabVisible}
            onCanvasReady={handleCanvasReady}
          />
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
