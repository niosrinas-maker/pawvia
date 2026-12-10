"use client";

import { cn } from "@/lib/cn";

export interface SwatchProps {
  colorHex: string;
  label: string;
  selected?: boolean;
  onClick?: () => void;
  size?: "sm" | "md";
}

export function Swatch({
  colorHex,
  label,
  selected = false,
  onClick,
  size = "md",
}: SwatchProps) {
  const dimension = size === "sm" ? "h-5 w-5" : "h-7 w-7";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-full border-2 p-0.5 transition-transform cursor-pointer",
        selected ? "border-chocolate scale-110" : "border-chocolate/20 hover:border-chocolate/50",
      )}
    >
      <span
        className={cn("block rounded-full border border-black/10", dimension)}
        style={{ backgroundColor: colorHex }}
      />
    </button>
  );
}
