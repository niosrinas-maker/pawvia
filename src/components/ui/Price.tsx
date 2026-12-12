import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";

export interface PriceProps {
  priceKwd: number;
  salePriceKwd?: number | null;
  locale: AppLocale | string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Price({
  priceKwd,
  salePriceKwd,
  locale,
  size = "md",
  className,
}: PriceProps) {
  const hasSale = typeof salePriceKwd === "number" && salePriceKwd < priceKwd;
  const activePrice = hasSale ? salePriceKwd : priceKwd;

  const sizeClass =
    size === "lg"
      ? "text-xl font-bold"
      : size === "sm"
        ? "text-sm font-bold"
        : "text-base font-bold";

  return (
    <div
      dir="ltr"
      data-testid="price-display"
      className={cn("inline-flex flex-wrap items-baseline gap-2", className)}
    >
      <span className={cn(sizeClass, hasSale ? "text-blush-deep" : "text-chocolate")}>
        {formatKWD(activePrice, locale)}
      </span>
      {hasSale && (
        <span className="text-xs font-medium text-chocolate-soft line-through">
          {formatKWD(priceKwd, locale)}
        </span>
      )}
    </div>
  );
}
