import type { ImageCrop } from "@/types/db";

/** Desktop hover magnifier magnification factor (exported per spec). */
export const ZOOM = 2.5;

/** Minimum naturalWidth / displayedWidth ratio required to enable hover zoom. */
export const QUALITY_GATE_RATIO = 1.8;

/** Minimum horizontal viewport space (px) required for the side flyout before in-frame fallback. */
export const MIN_FLYOUT_WIDTH = 320;

/** Maximum vertical scroll delta (px) before an active hover zoom closes automatically. */
export const SCROLL_CLOSE_THRESHOLD = 80;

/** Fullscreen lightbox zoom bounds and step sizes. */
export const LIGHTBOX_MIN_ZOOM = 1;
export const LIGHTBOX_TOGGLE_ZOOM = 2;
export const LIGHTBOX_MAX_ZOOM = 3;
export const LIGHTBOX_ZOOM_STEP = 0.5;
export const LIGHTBOX_WHEEL_STEP = 0.25;

export type ZoomObjectFit = "contain" | "cover";
export type HoverZoomMode = "flyout" | "in_frame";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HoverZoomGeometryParams {
  pointerX: number;
  pointerY: number;
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  objectFit: ZoomObjectFit;
  mode: HoverZoomMode;
  zoomFactor?: number;
  flyoutW?: number;
  flyoutH?: number;
  crop?: ImageCrop | null;
}

export interface HoverZoomGeometry {
  contentRect: Rect;
  lensX: number;
  lensY: number;
  lensW: number;
  lensH: number;
  flyoutRenderW: number;
  flyoutRenderH: number;
  bgSizeW: number;
  bgSizeH: number;
  bgPosX: number;
  bgPosY: number;
  inFrame: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Computes the rendered image content rectangle relative to its container,
 * accounting for both `object-contain` letterboxing and `object-cover` cropping.
 */
export function computeImageContentRect(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number,
  objectFit: ZoomObjectFit,
): Rect {
  if (
    containerW <= 0 ||
    containerH <= 0 ||
    naturalW <= 0 ||
    naturalH <= 0 ||
    !Number.isFinite(containerW) ||
    !Number.isFinite(containerH) ||
    !Number.isFinite(naturalW) ||
    !Number.isFinite(naturalH)
  ) {
    return {
      x: 0,
      y: 0,
      width: Math.max(0, containerW),
      height: Math.max(0, containerH),
    };
  }

  const scale =
    objectFit === "contain"
      ? Math.min(containerW / naturalW, containerH / naturalH)
      : Math.max(containerW / naturalW, containerH / naturalH);

  const width = naturalW * scale;
  const height = naturalH * scale;

  return {
    x: (containerW - width) / 2,
    y: (containerH - height) / 2,
    width,
    height,
  };
}

/**
 * Quality gate: enables hover zoom only when the highest-resolution source's
 * natural width is at least `minRatio` (default 1.8x) its rendered width.
 */
export function meetsZoomQualityGate(
  naturalWidth: number,
  displayedWidth: number,
  minRatio: number = QUALITY_GATE_RATIO,
): boolean {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(displayedWidth) ||
    !Number.isFinite(minRatio) ||
    naturalWidth <= 0 ||
    displayedWidth <= 0 ||
    minRatio <= 0
  ) {
    return false;
  }
  return naturalWidth >= displayedWidth * minRatio;
}

/**
 * Checks whether a pointer coordinate (relative to the container) falls on the
 * actual rendered image area rather than `object-contain` letterbox space.
 */
export function isPointerInsideImageArea(
  pointerX: number,
  pointerY: number,
  containerW: number,
  containerH: number,
  contentRect: Rect,
  objectFit: ZoomObjectFit,
): boolean {
  if (pointerX < 0 || pointerY < 0 || pointerX > containerW || pointerY > containerH) {
    return false;
  }
  if (objectFit === "cover") return true;
  return (
    pointerX >= contentRect.x &&
    pointerX <= contentRect.x + contentRect.width &&
    pointerY >= contentRect.y &&
    pointerY <= contentRect.y + contentRect.height
  );
}

/**
 * Computes lens rectangle, flyout dimensions, and zoomed background sizing/offset
 * with strict clamping so edges never expose blank gaps.
 */
export function computeHoverZoomGeometry({
  pointerX,
  pointerY,
  containerW,
  containerH,
  naturalW,
  naturalH,
  objectFit,
  mode,
  zoomFactor = ZOOM,
  flyoutW = containerW,
  flyoutH = containerH,
  crop = null,
}: HoverZoomGeometryParams): HoverZoomGeometry {
  const safeZoom = Math.max(1, zoomFactor);
  const contentRect = computeImageContentRect(
    containerW,
    containerH,
    naturalW,
    naturalH,
    objectFit,
  );

  // Visible bounds where the lens may travel (content box for contain, container box for cover)
  const visX = objectFit === "contain" ? Math.max(0, contentRect.x) : 0;
  const visY = objectFit === "contain" ? Math.max(0, contentRect.y) : 0;
  const visW =
    objectFit === "contain"
      ? Math.min(containerW, contentRect.width)
      : Math.max(0, containerW);
  const visH =
    objectFit === "contain"
      ? Math.min(containerH, contentRect.height)
      : Math.max(0, containerH);

  let rawBgSizeW = Math.max(visW, contentRect.width * safeZoom);
  let rawBgSizeH = Math.max(visH, contentRect.height * safeZoom);
  let lensX: number;
  let lensY: number;
  let lensW: number;
  let lensH: number;
  let flyoutRenderW: number;
  let flyoutRenderH: number;
  let rawBgPosX: number;
  let rawBgPosY: number;

  if (mode === "flyout") {
    const safeFlyoutW = Math.max(1, flyoutW);
    const safeFlyoutH = Math.max(1, flyoutH);
    lensW = Math.min(visW, safeFlyoutW / safeZoom);
    lensH = Math.min(visH, safeFlyoutH / safeZoom);
    flyoutRenderW = lensW * safeZoom;
    flyoutRenderH = lensH * safeZoom;

    lensX = clamp(pointerX - lensW / 2, visX, visX + visW - lensW);
    lensY = clamp(pointerY - lensH / 2, visY, visY + visH - lensH);

    // Offset inside the full scaled image (contentRect.x/y is <= 0 for cover, >= 0 for contain)
    rawBgPosX = -clamp(
      (lensX - contentRect.x) * safeZoom,
      0,
      Math.max(0, rawBgSizeW - flyoutRenderW),
    );
    rawBgPosY = -clamp(
      (lensY - contentRect.y) * safeZoom,
      0,
      Math.max(0, rawBgSizeH - flyoutRenderH),
    );
  } else {
    // In-frame fallback: zooms directly inside the visible image frame
    lensW = visW;
    lensH = visH;
    lensX = visX;
    lensY = visY;
    flyoutRenderW = visW;
    flyoutRenderH = visH;

    const u = visW > 0 ? clamp((pointerX - visX) / visW, 0, 1) : 0.5;
    const v = visH > 0 ? clamp((pointerY - visY) / visH, 0, 1) : 0.5;

    if (objectFit === "cover") {
      const hiddenLeft = Math.max(0, -contentRect.x);
      const hiddenTop = Math.max(0, -contentRect.y);
      rawBgPosX = -clamp(
        hiddenLeft * safeZoom + u * visW * (safeZoom - 1),
        0,
        Math.max(0, rawBgSizeW - visW),
      );
      rawBgPosY = -clamp(
        hiddenTop * safeZoom + v * visH * (safeZoom - 1),
        0,
        Math.max(0, rawBgSizeH - visH),
      );
    } else {
      rawBgSizeW = Math.max(visW, contentRect.width * safeZoom);
      rawBgSizeH = Math.max(visH, contentRect.height * safeZoom);
      rawBgPosX = -clamp(
        u * (rawBgSizeW - visW),
        0,
        Math.max(0, rawBgSizeW - visW),
      );
      rawBgPosY = -clamp(
        v * (rawBgSizeH - visH),
        0,
        Math.max(0, rawBgSizeH - visH),
      );
    }
  }

  let bgSizeW = rawBgSizeW;
  let bgSizeH = rawBgSizeH;
  let bgPosX = rawBgPosX;
  let bgPosY = rawBgPosY;

  if (crop && crop.w > 0 && crop.h > 0) {
    const safeW = Math.max(0.05, Math.min(1, crop.w));
    const safeH = Math.max(0.05, Math.min(1, crop.h));
    bgSizeW = rawBgSizeW / safeW;
    bgSizeH = rawBgSizeH / safeH;
    bgPosX = rawBgPosX - crop.x * bgSizeW;
    bgPosY = rawBgPosY - crop.y * bgSizeH;
  }

  return {
    contentRect,
    lensX,
    lensY,
    lensW,
    lensH,
    flyoutRenderW,
    flyoutRenderH,
    bgSizeW,
    bgSizeH,
    bgPosX,
    bgPosY,
    inFrame: mode === "in_frame",
  };
}

/**
 * Available horizontal space (px) on the `inline-end` side of the gallery wrapper.
 */
export function computeAvailableFlyoutWidth(
  galleryRect: { left: number; right: number },
  viewportWidth: number,
  isRtl: boolean,
  gap: number = 16,
  margin: number = 16,
): number {
  const space = isRtl
    ? galleryRect.left - gap - margin
    : viewportWidth - galleryRect.right - gap - margin;
  return Math.max(0, Math.floor(space));
}

export function shouldUseInFrameFallback(
  availableWidth: number,
  ancestorClips: boolean,
): boolean {
  return ancestorClips || availableWidth < MIN_FLYOUT_WIDTH;
}

/**
 * Returns true if any ancestor between `element` and `document.body` (exclusive)
 * clips horizontal overflow and would cut off a side flyout.
 */
export function hasClippingAncestor(element: HTMLElement | null): boolean {
  if (!element || typeof window === "undefined") return false;
  let node = element.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const ox = style.overflowX;
    if (ox === "hidden" || ox === "clip" || ox === "auto" || ox === "scroll") {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Clamps pan offsets (px) for a centered zoom surface so zoomed edges never show blank gaps.
 */
export function clampPanOffset(
  panX: number,
  panY: number,
  containerW: number,
  containerH: number,
  zoom: number,
  contentW: number = containerW,
  contentH: number = containerH,
): { x: number; y: number } {
  const safeZoom = Math.max(1, zoom);
  const scaledW = Math.max(0, contentW) * safeZoom;
  const scaledH = Math.max(0, contentH) * safeZoom;

  const maxPanX = Math.max(0, (scaledW - Math.max(0, containerW)) / 2);
  const maxPanY = Math.max(0, (scaledH - Math.max(0, containerH)) / 2);

  const x = clamp(panX, -maxPanX, maxPanX);
  const y = clamp(panY, -maxPanY, maxPanY);
  return {
    x: x === 0 ? 0 : x,
    y: y === 0 ? 0 : y,
  };
}

/**
 * Computes clamped pan offset so the pixel under `(pointX, pointY)` relative to the
 * container center stays anchored when zoom changes from `currentZoom` to `nextZoom`.
 */
export function computeZoomAtPoint(params: {
  currentZoom: number;
  nextZoom: number;
  panX: number;
  panY: number;
  pointX: number;
  pointY: number;
  containerW: number;
  containerH: number;
  contentW?: number;
  contentH?: number;
}): { zoom: number; panX: number; panY: number } {
  const {
    currentZoom,
    nextZoom,
    panX,
    panY,
    pointX,
    pointY,
    containerW,
    containerH,
    contentW = containerW,
    contentH = containerH,
  } = params;

  const clampedZoom = clamp(nextZoom, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM);
  if (clampedZoom <= LIGHTBOX_MIN_ZOOM + 0.001) {
    return { zoom: LIGHTBOX_MIN_ZOOM, panX: 0, panY: 0 };
  }

  const ratio = clampedZoom / Math.max(1, currentZoom);
  const cx = containerW / 2;
  const cy = containerH / 2;
  const offsetX = pointX - cx;
  const offsetY = pointY - cy;

  const rawPanX = offsetX - (offsetX - panX) * ratio;
  const rawPanY = offsetY - (offsetY - panY) * ratio;

  const clamped = clampPanOffset(
    rawPanX,
    rawPanY,
    containerW,
    containerH,
    clampedZoom,
    contentW,
    contentH,
  );

  return {
    zoom: Number(clampedZoom.toFixed(3)),
    panX: clamped.x,
    panY: clamped.y,
  };
}

/**
 * Clamps pinch-to-zoom ratio cleanly between 1x and 3x.
 */
export function clampPinchZoom(
  initialZoom: number,
  startDist: number,
  currentDist: number,
): number {
  if (!Number.isFinite(startDist) || startDist <= 0 || !Number.isFinite(currentDist)) {
    return clamp(initialZoom, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM);
  }
  const scaled = initialZoom * (currentDist / startDist);
  return Number(clamp(scaled, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM).toFixed(3));
}

/**
 * Maps ArrowLeft/ArrowRight to slide step delta, mirrored cleanly in RTL.
 */
export function resolveLightboxArrowDelta(
  key: "ArrowLeft" | "ArrowRight",
  isRtl: boolean,
): -1 | 1 {
  if (key === "ArrowLeft") return isRtl ? 1 : -1;
  return isRtl ? -1 : 1;
}

/**
 * Locks document body scroll while compensating for scrollbar width via `paddingInlineEnd`
 * to prevent layout shift. Returns an idempotent restore function for close/unmount.
 */
export function lockBodyScroll(doc: Document = document): () => void {
  const body = doc.body;
  const win = doc.defaultView;
  const prevOverflow = body.style.overflow;
  const prevPaddingInlineEnd = body.style.paddingInlineEnd;

  const scrollbarWidth = win
    ? Math.max(0, win.innerWidth - doc.documentElement.clientWidth)
    : 0;

  body.style.overflow = "hidden";
  if (scrollbarWidth > 0) {
    const computedInlineEnd = win
      ? parseFloat(win.getComputedStyle(body).paddingInlineEnd) || 0
      : 0;
    body.style.paddingInlineEnd = `${computedInlineEnd + scrollbarWidth}px`;
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    body.style.overflow = prevOverflow;
    body.style.paddingInlineEnd = prevPaddingInlineEnd;
  };
}
