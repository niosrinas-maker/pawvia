import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "sale" | "new" | "bestseller" | "low_stock" | "success" | "neutral";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  sale: "bg-danger text-white",
  new: "bg-chocolate text-cream",
  bestseller: "bg-blush text-chocolate",
  low_stock: "bg-warning/25 text-chocolate border border-warning/60",
  success: "bg-success text-white",
  neutral: "bg-peach text-chocolate",
};

export interface BadgeProps {
  variant?: BadgeVariant;
  className?: string;
  children: ReactNode;
}

export function Badge({ variant = "neutral", className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold tracking-wide",
        BADGE_CLASSES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
