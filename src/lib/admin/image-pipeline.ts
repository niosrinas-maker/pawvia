import imageCompression from "browser-image-compression";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import type { PhotoSlotKind } from "@/lib/product-import/photos";

export const PRODUCT_IMAGE_MAX_DIM = 1600;
export const PRODUCT_IMAGE_WEBP_QUALITY = 0.85;
export const PRODUCT_IMAGE_MAX_SIZE_MB = 1.5;
export const BRAND_CREAM_HEX = "#FAF6F0";
export const ASPECT_RATIO_TOLERANCE = 0.03;

export interface CompressProductImageOptions {
  slotName: string;
  flattenCream?: boolean;
  onProgress?: (percent0To100: number) => void;
}

export type CompressProductImageResult =
  | {
      ok: true;
      file: File;
      originalBytes: number;
      compressedBytes: number;
    }
  | {
      ok: false;
      error: string;
    };

export interface AspectRatioCheckResult {
  matches: boolean;
  expectedLabel: "1:1" | "4:5" | null;
  actualRatioLabel: string;
  warning: string | null;
}

/**
 * Checks image pixel dimensions against storefront slot ratios (3% tolerance):
 * - main/studio: expects 1:1
 * - lifestyle & macro: expects 4:5
 */
export function checkImageAspectRatio(
  width: number,
  height: number,
  slotKind: PhotoSlotKind,
): AspectRatioCheckResult {
  if (width <= 0 || height <= 0) {
    return {
      matches: true,
      expectedLabel: null,
      actualRatioLabel: "unknown",
      warning: null,
    };
  }

  const ratio = width / height;
  const actualRatioLabel = `${width}×${height} (${ratio.toFixed(2)}:1)`;

  let expectedRatio: number | null = null;
  let expectedLabel: "1:1" | "4:5" | null = null;

  if (slotKind === "main") {
    expectedRatio = 1.0;
    expectedLabel = "1:1";
  } else if (slotKind === "lifestyle" || slotKind === "macro") {
    expectedRatio = 0.8;
    expectedLabel = "4:5";
  }

  if (expectedRatio === null || expectedLabel === null) {
    return { matches: true, expectedLabel: null, actualRatioLabel, warning: null };
  }

  const diff = Math.abs(ratio - expectedRatio) / expectedRatio;
  if (diff <= ASPECT_RATIO_TOLERANCE) {
    return { matches: true, expectedLabel, actualRatioLabel, warning: null };
  }

  return {
    matches: false,
    expectedLabel,
    actualRatioLabel,
    warning: `Aspect ratio ${actualRatioLabel} differs from recommended ${expectedLabel}.`,
  };
}

export async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number } | null>((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        resolve(width > 0 && height > 0 ? { width, height } : null);
      };
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function flattenFileOntoCreamCanvas(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Unable to decode image for background flattening."));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, PRODUCT_IMAGE_MAX_DIM / Math.max(natW, natH));
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas unavailable.");
    }

    ctx.fillStyle = BRAND_CREAM_HEX;
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", PRODUCT_IMAGE_WEBP_QUALITY),
    );
    if (!blob) {
      throw new Error("Failed to encode flattened WebP.");
    }
    return new File([blob], file.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Shared browser-side image validation + WebP derivative compression pipeline
 * used by both MultiAngleUploader and Bulk Photo Import (max 1600px, quality ~0.85).
 * Preserves PNG/WebP transparency (alpha channel) unless `flattenCream` is enabled.
 */
export async function compressProductImageFile(
  file: File,
  options: CompressProductImageOptions,
): Promise<CompressProductImageResult> {
  const rawCheck = validateImageUpload(
    { name: file.name, type: file.type, size: file.size },
    "raw",
  );
  if (!rawCheck.ok) {
    return { ok: false, error: rawCheck.error };
  }

  const runCompression = (inputFile: File, useWebWorker: boolean) =>
    imageCompression(inputFile, {
      maxWidthOrHeight: PRODUCT_IMAGE_MAX_DIM,
      maxSizeMB: PRODUCT_IMAGE_MAX_SIZE_MB,
      fileType: "image/webp",
      initialQuality: PRODUCT_IMAGE_WEBP_QUALITY,
      useWebWorker,
      onProgress: (pct) => options.onProgress?.(Math.max(0, Math.min(100, Math.round(pct)))),
    });

  try {
    const sourceFile = options.flattenCream ? await flattenFileOntoCreamCanvas(file) : file;
    const canUseWorker = typeof Worker !== "undefined";
    let compressed: File;
    try {
      compressed = await runCompression(sourceFile, canUseWorker);
    } catch (workerErr) {
      if (!canUseWorker) throw workerErr;
      compressed = await runCompression(sourceFile, false);
    }

    const safeSlot = options.slotName.replace(/[^a-zA-Z0-9_-]/g, "") || "image";
    const webpFile = new File([compressed], `${safeSlot}.webp`, { type: "image/webp" });

    return {
      ok: true,
      file: webpFile,
      originalBytes: file.size,
      compressedBytes: webpFile.size,
    };
  } catch {
    return {
      ok: false,
      error: `Failed to compress "${file.name}" into WebP.`,
    };
  }
}

export { generateCroppedWebpFile } from "@/lib/admin/crop-webp";
