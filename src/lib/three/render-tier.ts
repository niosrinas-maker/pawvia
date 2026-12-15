export type RenderTier = "high" | "medium" | "static";

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

export function isSoftwareWebGLRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "");
    return /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render/i.test(renderer);
  } catch {
    return false;
  }
}

export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  try {
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (gl2) {
      return !(window.innerWidth < 768 && isSoftwareWebGLRenderer(gl2));
    }
    const gl =
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true }) ??
      canvas.getContext("experimental-webgl");
    if (!gl) return false;
    const ctx = gl as WebGLRenderingContext;
    return !(window.innerWidth < 768 && isSoftwareWebGLRenderer(ctx));
  } catch {
    return false;
  }
}

/**
 * Determines the 3D render tier per section 9 of PAWVIA_MASTER_SPEC.md:
 * - "static": no WebGL, prefers-reduced-motion, Save-Data, constrained hardware,
 *   or mobile viewports unless hardware qualifies as high-tier with Save-Data off
 * - "medium": moderate desktop/tablet hardware
 * - "high": desktop/capable GPU with WebGL2/WebGL (or flagship mobile with Save-Data off)
 */
export function getRenderTier(): RenderTier {
  if (typeof window === "undefined") {
    return "static";
  }

  const params = new URLSearchParams(window.location.search);
  const override = params.get("tier");
  if (override === "static" || override === "medium" || override === "high") {
    return override;
  }

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return "static";
  }

  const nav = navigator as NavigatorWithDeviceHints;
  if (nav.connection?.saveData) {
    return "static";
  }

  if (!detectWebGLSupport()) {
    return "static";
  }

  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const width = window.innerWidth;

  if (cores <= 2 || memory <= 2) {
    return "static";
  }

  if (width < 768) {
    return "static";
  }

  if (cores <= 4 || memory <= 4) {
    return "medium";
  }

  return "high";
}

export function getCappedDpr(tier: RenderTier): number {
  if (typeof window === "undefined") return 1;
  if (tier === "static") return 1;
  if (tier === "medium") return 1;
  const isMobile = window.innerWidth < 768;
  const maxDpr = isMobile ? 1.25 : 1.5;
  return Math.min(window.devicePixelRatio || 1, maxDpr);
}
