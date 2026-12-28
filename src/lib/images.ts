import type { CSSProperties } from "react";
import type { ImageCrop, ImageEntry } from "@/types/db";

export function isPlaceholderImageEntry(entry: ImageEntry | undefined | null): boolean {
  if (!entry) return true;
  const url = typeof entry === "string" ? entry : entry.url;
  return !url || url.startsWith("placeholder://");
}

export function resolveImageUrl(entry: ImageEntry | undefined | null): string {
  if (!entry) return "/demo/crops/hero-cat.webp";
  if (typeof entry === "string") return entry;
  return entry.url;
}

export function resolveImageCrop(entry: ImageEntry | undefined | null): ImageCrop | null {
  if (!entry || typeof entry === "string") return null;
  return entry.crop ?? null;
}

/**
 * Computes CSS transform/object-position styling so a cropped region inside a collage image
 * fills its frame cleanly.
 */
export function getCropStyle(crop: ImageCrop | null): CSSProperties | undefined {
  if (!crop) return undefined;
  const cx = (crop.x + crop.w / 2) * 100;
  const cy = (crop.y + crop.h / 2) * 100;
  const scale = Math.min(3, Math.max(1, 1 / Math.max(crop.w, crop.h)));

  return {
    objectPosition: `${cx.toFixed(1)}% ${cy.toFixed(1)}%`,
    transform: scale > 1.05 ? `scale(${scale.toFixed(2)})` : undefined,
    transformOrigin: `${cx.toFixed(1)}% ${cy.toFixed(1)}%`,
  };
}
