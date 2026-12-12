import type { ImageCrop } from "@/types/db";

const MAX_DERIVATIVE_DIM = 1600;
const WEBP_QUALITY = 0.85;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to load source image for cropping."));
    img.src = url;
  });
}

/**
 * Generates a real cropped WebP derivative File in the browser from a source URL and
 * normalized {x, y, w, h} rectangle, avoiding shipping full collages for CSS cropping.
 */
export async function generateCroppedWebpFile(
  sourceUrl: string,
  crop: ImageCrop,
  fileNameBase: string,
): Promise<File> {
  const img = await loadImage(sourceUrl);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) {
    throw new Error("Source image has zero dimensions.");
  }

  const sx = Math.max(0, Math.round(crop.x * natW));
  const sy = Math.max(0, Math.round(crop.y * natH));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.w * natW)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.h * natH)));

  const scale = Math.min(1, MAX_DERIVATIVE_DIM / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable.");
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", WEBP_QUALITY),
  );
  if (!blob) {
    throw new Error("Failed to encode cropped WebP derivative.");
  }

  return new File([blob], `${fileNameBase}.webp`, { type: "image/webp" });
}
