import Image from "next/image";
import type { CSSProperties } from "react";
import { resolveImageCrop, resolveImageUrl } from "@/lib/images";
import type { ImageEntry } from "@/types/db";
import { cn } from "@/lib/cn";

export function isPlaceholderImageEntry(entry: ImageEntry | undefined | null): boolean {
  if (!entry) return true;
  const url = typeof entry === "string" ? entry : entry.url;
  return !url || url.startsWith("placeholder://");
}

interface CroppedImageProps {
  entry: ImageEntry | undefined | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  fetchPriority?: "high" | "low" | "auto";
  sizes?: string;
}

/**
 * Renders either a full image or a normalized {x,y,w,h} collage crop without
 * leaking neighboring collage panels or white divider lines.
 * Coordinates are always physical top-left (dir="ltr") regardless of RTL page direction.
 */
export function CroppedImage({
  entry,
  alt,
  className,
  imgClassName,
  priority = false,
  fetchPriority,
  sizes = "(max-width: 640px) 92vw, (max-width: 1024px) 48vw, 33vw",
}: CroppedImageProps) {
  const url = resolveImageUrl(entry);
  const crop = resolveImageCrop(entry);

  if (!crop) {
    return (
      <div className={cn("relative h-full w-full overflow-hidden", className)}>
        <Image
          src={url}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          fetchPriority={fetchPriority}
          className={cn("object-cover", imgClassName)}
        />
      </div>
    );
  }

  const safeW = Math.max(0.05, Math.min(1, crop.w));
  const safeH = Math.max(0.05, Math.min(1, crop.h));
  const style: CSSProperties = {
    position: "absolute",
    width: `${(100 / safeW).toFixed(3)}%`,
    height: `${(100 / safeH).toFixed(3)}%`,
    left: `${(-(crop.x / safeW) * 100).toFixed(3)}%`,
    top: `${(-(crop.y / safeH) * 100).toFixed(3)}%`,
    maxWidth: "none",
    objectFit: "cover",
  };

  return (
    <div dir="ltr" className={cn("relative h-full w-full overflow-hidden", className)}>
      <Image
        src={url}
        alt={alt}
        width={900}
        height={900}
        sizes={sizes}
        priority={priority}
        fetchPriority={fetchPriority}
        style={style}
        className={imgClassName}
      />
    </div>
  );
}
