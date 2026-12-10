import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

export interface RatingStarsProps {
  rating: number;
  count?: number;
  ariaLabel?: string;
  className?: string;
}

export function RatingStars({ rating, count, ariaLabel, className }: RatingStarsProps) {
  const clamped = Math.max(0, Math.min(5, rating));

  return (
    <div
      className={cn("inline-flex items-center gap-1", className)}
      aria-label={ariaLabel ?? `${clamped.toFixed(1)} out of 5`}
    >
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((index) => {
          const filled = index <= Math.round(clamped);
          return (
            <Star
              key={index}
              className={cn(
                "h-3.5 w-3.5",
                filled ? "fill-warning text-warning" : "fill-peach text-chocolate/25",
              )}
              aria-hidden="true"
            />
          );
        })}
      </div>
      {typeof count === "number" && (
        <span className="text-xs font-medium text-chocolate-soft">({count})</span>
      )}
    </div>
  );
}
