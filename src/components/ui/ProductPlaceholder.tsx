import {
  BedDouble,
  Bone,
  Heart,
  Ribbon,
  Shirt,
  Sparkles,
  Utensils,
} from "lucide-react";
import { PawGlyph } from "@/components/ui/PawviaWordmark";
import { cn } from "@/lib/cn";
import type { ProductCategory } from "@/types/db";

interface ProductPlaceholderProps {
  category: ProductCategory;
  label?: string;
  className?: string;
  compact?: boolean;
}

const CATEGORY_ICON_MAP = {
  clothing: Shirt,
  collars_leashes: Ribbon,
  toys: Bone,
  bowls_feeders: Utensils,
  beds_grooming: BedDouble,
  accessories: Sparkles,
} as const;

export function ProductPlaceholder({
  category,
  label,
  className,
  compact = false,
}: ProductPlaceholderProps) {
  const Icon = CATEGORY_ICON_MAP[category] ?? Sparkles;

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-cream via-peach to-[#F9D6DC] p-4 text-center select-none",
        className,
      )}
    >
      {/* Subtle decorative paw prints */}
      <PawGlyph
        aria-hidden="true"
        className="pointer-events-none absolute top-4 start-4 h-7 w-7 -rotate-12 text-blush/35"
      />
      <PawGlyph
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 end-4 h-8 w-8 rotate-12 text-chocolate/10"
      />
      <Heart
        aria-hidden="true"
        className="pointer-events-none absolute top-5 end-6 h-4 w-4 fill-blush-deep/30 text-blush-deep/30"
      />

      {/* Circular boutique badge */}
      <div
        className={cn(
          "relative flex items-center justify-center rounded-full border-2 border-white bg-white/85 text-chocolate shadow-paw-soft",
          compact ? "h-16 w-16" : "h-24 w-24",
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn("text-blush-deep", compact ? "h-7 w-7" : "h-10 w-10")}
        />
      </div>

      {label && !compact && (
        <span className="mt-3 max-w-[85%] rounded-full bg-white/80 px-3 py-1 font-display text-xs font-semibold text-chocolate shadow-xs line-clamp-1">
          {label}
        </span>
      )}
    </div>
  );
}
