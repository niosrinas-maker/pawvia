import Image from "next/image";
import type { CSSProperties, SyntheticEvent } from "react";
import { isPlaceholderImageEntry, resolveImageCrop, resolveImageUrl } from "@/lib/images";
import type { ImageEntry } from "@/types/db";
import { cn } from "@/lib/cn";

export { isPlaceholderImageEntry };

interface CroppedImageProps {
  entry: ImageEntry | undefined | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  preload?: boolean;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  sizes?: string;
  onImageLoad?: (img: HTMLImageElement) => void;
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
  preload = false,
  loading,
  fetchPriority,
  sizes = "(max-width: 640px) 80vw, (max-width: 1024px) 44vw, 33vw",
  onImageLoad,
}: CroppedImageProps) {
  const url = resolveImageUrl(entry);
  const crop = resolveImageCrop(entry);
  // Next.js 16: never combine `preload={true}` with the `loading` prop.
  const imgLoadingProps = preload ? { preload: true } : loading ? { loading } : {};
  const handleLoad = onImageLoad
    ? (e: SyntheticEvent<HTMLImageElement>) => onImageLoad(e.currentTarget)
    : undefined;

  if (!crop) {
    return (
      <div className={cn("relative h-full w-full overflow-hidden", className)}>
        <Image
          src={url}
          alt={alt}
          fill
          sizes={sizes}
          {...imgLoadingProps}
          fetchPriority={fetchPriority}
          onLoad={handleLoad}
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
        {...imgLoadingProps}
        fetchPriority={fetchPriority}
        onLoad={handleLoad}
        style={style}
        className={imgClassName}
      />
    </div>
  );
}
