"use client";

import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "icon";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-chocolate text-cream hover:bg-[#3a1d13] active:scale-[0.98] shadow-paw-soft",
  secondary:
    "bg-blush text-chocolate hover:bg-[#ec879a] active:scale-[0.98] shadow-paw-soft",
  ghost:
    "bg-transparent text-chocolate hover:bg-peach active:bg-peach/80",
  icon:
    "bg-white text-chocolate border border-chocolate/10 hover:bg-peach shadow-paw-soft",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-11 sm:min-h-9 px-4 text-sm",
  md: "h-11 px-6 text-sm sm:text-base",
  lg: "h-13 px-8 text-base",
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-11 w-11 sm:h-9 sm:w-9 p-0",
  md: "h-11 w-11 p-0",
  lg: "h-12 w-12 p-0",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  ref,
  className,
  disabled,
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        variant === "icon" ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
