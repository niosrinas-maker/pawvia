// @vitest-environment jsdom
import React, { useRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import arMessages from "@/messages/ar.json";
import FullscreenLightbox, {
  type LightboxSlide,
} from "@/components/product/FullscreenLightbox";
import { isZoomableSlide, type GallerySlide } from "@/components/product/ProductGallery";
import {
  MIN_FLYOUT_WIDTH,
  ZOOM,
  clampPanOffset,
  clampPinchZoom,
  computeAvailableFlyoutWidth,
  computeHoverZoomGeometry,
  computeImageContentRect,
  computeZoomAtPoint,
  isPointerInsideImageArea,
  lockBodyScroll,
  meetsZoomQualityGate,
  resolveLightboxArrowDelta,
  shouldUseInFrameFallback,
} from "@/lib/zoom";

vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    fill: _fill,
    ...rest
  }: {
    src: string;
    alt: string;
    fill?: boolean;
    [key: string]: unknown;
  }) => {
    void _fill;
    return React.createElement("img", { src, alt, ...rest });
  },
}));

const MOCK_SLIDES: LightboxSlide[] = [
  { id: "s1", url: "/demo/crops/nordic-front.webp", alt: "Slide 1" },
  { id: "s2", url: "/demo/crops/nordic-side.webp", alt: "Slide 2" },
  { id: "s3", url: "/demo/crops/nordic-back.webp", alt: "Slide 3" },
];

function LightboxHarness({
  locale = "en",
  initialOpen = false,
  initialIndex = 0,
}: {
  locale?: "en" | "ar";
  initialOpen?: boolean;
  initialIndex?: number;
}) {
  const [open, setOpen] = useState(initialOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const messages = locale === "ar" ? arMessages : enMessages;

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div data-testid="background-app">
        <button
          ref={triggerRef}
          type="button"
          data-testid="open-trigger"
          onClick={() => setOpen(true)}
        >
          Open
        </button>
      </div>
      {open && (
        <FullscreenLightbox
          open={open}
          onClose={() => setOpen(false)}
          slides={MOCK_SLIDES}
          initialIndex={initialIndex}
          productName="Nordic Sweater"
          isRtl={locale === "ar"}
          returnFocusRef={triggerRef}
        />
      )}
    </NextIntlClientProvider>
  );
}

describe("PDP Magnifier Zoom & Geometry Utilities", () => {
  it("exports ZOOM = 2.5 and enforces the 1.8x quality gate strictly", () => {
    expect(ZOOM).toBe(2.5);
    expect(meetsZoomQualityGate(900, 500)).toBe(true); // exact 1.8x
    expect(meetsZoomQualityGate(899, 500)).toBe(false); // below 1.8x
    expect(meetsZoomQualityGate(1600, 500)).toBe(true);
    expect(meetsZoomQualityGate(506, 500)).toBe(false);
    expect(meetsZoomQualityGate(0, 500)).toBe(false);
    expect(meetsZoomQualityGate(1200, 0)).toBe(false);
    expect(meetsZoomQualityGate(Number.NaN, 500)).toBe(false);
  });

  it("computes rendered content rect for object-contain and object-cover", () => {
    // Portrait image inside square container (contain -> horizontal letterboxing)
    const containPortrait = computeImageContentRect(500, 500, 500, 1000, "contain");
    expect(containPortrait.x).toBeCloseTo(125);
    expect(containPortrait.y).toBeCloseTo(0);
    expect(containPortrait.width).toBeCloseTo(250);
    expect(containPortrait.height).toBeCloseTo(500);

    expect(isPointerInsideImageArea(50, 250, 500, 500, containPortrait, "contain")).toBe(false);
    expect(isPointerInsideImageArea(250, 250, 500, 500, containPortrait, "contain")).toBe(true);

    // Landscape image inside square container (cover -> extends left/right)
    const coverLandscape = computeImageContentRect(500, 500, 1500, 1000, "cover");
    expect(coverLandscape.x).toBeCloseTo(-125);
    expect(coverLandscape.y).toBeCloseTo(0);
    expect(coverLandscape.width).toBeCloseTo(750);
    expect(coverLandscape.height).toBeCloseTo(500);
  });

  it("clamps lens and background strictly at all edges for cover & contain with zero blank gaps", () => {
    for (const objectFit of ["contain", "cover"] as const) {
      for (const mode of ["flyout", "in_frame"] as const) {
        for (const [px, py] of [
          [-200, -200],
          [0, 0],
          [999, 0],
          [0, 999],
          [999, 999],
        ] as const) {
          const g = computeHoverZoomGeometry({
            pointerX: px,
            pointerY: py,
            containerW: 500,
            containerH: 500,
            naturalW: objectFit === "contain" ? 1000 : 1800,
            naturalH: objectFit === "contain" ? 1600 : 1200,
            objectFit,
            mode,
            zoomFactor: ZOOM,
            flyoutW: 450,
            flyoutH: 500,
          });

          const visX = objectFit === "contain" ? Math.max(0, g.contentRect.x) : 0;
          const visY = objectFit === "contain" ? Math.max(0, g.contentRect.y) : 0;
          const visW =
            objectFit === "contain" ? Math.min(500, g.contentRect.width) : 500;
          const visH =
            objectFit === "contain" ? Math.min(500, g.contentRect.height) : 500;

          // Lens stays strictly inside visible image bounds
          expect(g.lensX).toBeGreaterThanOrEqual(visX - 0.01);
          expect(g.lensY).toBeGreaterThanOrEqual(visY - 0.01);
          expect(g.lensX + g.lensW).toBeLessThanOrEqual(visX + visW + 0.01);
          expect(g.lensY + g.lensH).toBeLessThanOrEqual(visY + visH + 0.01);

          // Background never exposes blank gaps on any edge
          expect(g.bgPosX).toBeLessThanOrEqual(0.01);
          expect(g.bgPosY).toBeLessThanOrEqual(0.01);
          expect(g.bgPosX + g.bgSizeW).toBeGreaterThanOrEqual(g.flyoutRenderW - 0.01);
          expect(g.bgPosY + g.bgSizeH).toBeGreaterThanOrEqual(g.flyoutRenderH - 0.01);
        }
      }
    }
  });

  it("computes available flyout width and in-frame fallback for LTR and RTL", () => {
    expect(MIN_FLYOUT_WIDTH).toBe(320);
    // LTR: 1280 - 616 - 16 - 16 = 632
    expect(computeAvailableFlyoutWidth({ left: 100, right: 616 }, 1280, false)).toBe(632);
    // RTL: 664 - 16 - 16 = 632
    expect(computeAvailableFlyoutWidth({ left: 664, right: 1180 }, 1280, true)).toBe(632);
    // Narrow space triggers fallback
    const tight = computeAvailableFlyoutWidth({ left: 100, right: 980 }, 1280, false);
    expect(tight).toBeLessThan(320);
    expect(shouldUseInFrameFallback(tight, false)).toBe(true);
    expect(shouldUseInFrameFallback(500, true)).toBe(true);
    expect(shouldUseInFrameFallback(500, false)).toBe(false);
  });

  it("clamps pinch zoom (1x-3x), pan offsets, and zoom-at-point anchoring", () => {
    expect(clampPinchZoom(1, 100, 50)).toBe(1);
    expect(clampPinchZoom(1, 100, 220)).toBe(2.2);
    expect(clampPinchZoom(2, 100, 400)).toBe(3);
    expect(clampPinchZoom(1.5, 0, 200)).toBe(1.5);

    // At 1x no pan allowed
    expect(clampPanOffset(50, -50, 400, 400, 1)).toEqual({ x: 0, y: 0 });
    // At 2x with full square image, max pan = (800 - 400) / 2 = 200
    expect(clampPanOffset(350, -350, 400, 400, 2)).toEqual({ x: 200, y: -200 });
    // Tall portrait contained inside 400x400 (content 200x400) at 2x: scaledW=400 -> maxPanX=0, scaledH=800 -> maxPanY=200
    expect(clampPanOffset(120, 280, 400, 400, 2, 200, 400)).toEqual({ x: 0, y: 200 });

    const zoomed = computeZoomAtPoint({
      currentZoom: 1,
      nextZoom: 2,
      panX: 0,
      panY: 0,
      pointX: 350,
      pointY: 200,
      containerW: 400,
      containerH: 400,
    });
    expect(zoomed.zoom).toBe(2);
    expect(zoomed.panX).toBeLessThan(0); // anchored toward right side
    expect(Math.abs(zoomed.panX)).toBeLessThanOrEqual(200);

    const reset = computeZoomAtPoint({
      currentZoom: 2,
      nextZoom: 1,
      panX: -150,
      panY: 100,
      pointX: 200,
      pointY: 200,
      containerW: 400,
      containerH: 400,
    });
    expect(reset).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });

  it("maps ArrowLeft/ArrowRight correctly in LTR and RTL and excludes spin/video slides", () => {
    expect(resolveLightboxArrowDelta("ArrowLeft", false)).toBe(-1);
    expect(resolveLightboxArrowDelta("ArrowRight", false)).toBe(1);
    expect(resolveLightboxArrowDelta("ArrowLeft", true)).toBe(1);
    expect(resolveLightboxArrowDelta("ArrowRight", true)).toBe(-1);

    const baseSlide: GallerySlide = {
      id: "1",
      kind: "main",
      entry: "/demo/a.webp",
      url: "/demo/a.webp",
      highResUrl: "/demo/a.webp",
      crop: null,
      alt: "A",
      colorHex: null,
    };
    expect(isZoomableSlide(baseSlide)).toBe(true);
    expect(isZoomableSlide({ ...baseSlide, kind: "spin_frame" })).toBe(false);
    expect(isZoomableSlide({ ...baseSlide, kind: "video" as unknown as GallerySlide["kind"] })).toBe(false);
  });
});

describe("Body Scroll Lock & Fullscreen Lightbox Accessibility", () => {
  beforeEach(() => {
    document.body.style.overflow = "auto";
    document.body.style.paddingInlineEnd = "4px";
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    Object.defineProperty(document.documentElement, "clientWidth", {
      value: 1265,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
    document.body.style.paddingInlineEnd = "";
  });

  it("locks body scroll, compensates scrollbar width via paddingInlineEnd, and restores cleanly", () => {
    const unlock = lockBodyScroll(document);
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.paddingInlineEnd).toBe("19px"); // 4 + (1280 - 1265)
    unlock();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.body.style.paddingInlineEnd).toBe("4px");
    // Idempotent second call
    unlock();
    expect(document.body.style.overflow).toBe("auto");
  });

  it("opens modal, sets background inert, returns focus on close, and cleans up scroll lock on unmount", () => {
    const { unmount } = render(<LightboxHarness locale="en" />);
    const trigger = screen.getByTestId("open-trigger");
    const bg = screen.getByTestId("background-app");

    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByTestId("pdp-fullscreen-lightbox")).toBeTruthy();
    expect(bg.hasAttribute("inert")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByTestId("lightbox-counter").textContent).toBe("1 / 3");

    // Close returns focus and restores background + scroll lock
    fireEvent.click(screen.getByTestId("lightbox-close"));
    expect(screen.queryByTestId("pdp-fullscreen-lightbox")).toBeNull();
    expect(bg.hasAttribute("inert")).toBe(false);
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(trigger);

    // Reopen and unmount directly -> scroll lock & inert still cleaned up
    fireEvent.click(trigger);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.body.style.paddingInlineEnd).toBe("4px");
  });

  it("supports keyboard shortcuts: +, -, 0, Escape resets zoom before closing, and RTL ArrowLeft/ArrowRight", () => {
    render(<LightboxHarness locale="ar" initialOpen={true} initialIndex={0} />);
    expect(screen.getByTestId("lightbox-counter").textContent).toBe("1 من 3");

    // RTL: ArrowLeft advances to next slide (2), ArrowRight goes back (1)
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("lightbox-counter").textContent).toBe("2 من 3");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("lightbox-counter").textContent).toBe("1 من 3");

    // Zoom in with + twice (1 -> 1.5 -> 2.0)
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("1.50");
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("2.00");

    // Zoom out with -
    fireEvent.keyDown(window, { key: "-" });
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("1.50");

    // Reset with 0
    fireEvent.keyDown(window, { key: "0" });
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("1.00");

    // Zoom in then Escape resets FIRST (stays open), second Escape closes
    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("1.50");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("pdp-fullscreen-lightbox")).toBeTruthy();
    expect(screen.getByTestId("lightbox-stage").getAttribute("data-zoom")).toBe("1.00");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("pdp-fullscreen-lightbox")).toBeNull();
  });
});
