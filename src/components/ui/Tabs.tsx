"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";

export interface TabOption {
  id: string;
  label: string;
  testId?: string;
}

export interface SegmentedControlProps {
  options: TabOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel = "Tabs",
  className,
}: SegmentedControlProps) {
  const layoutGroupId = useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-full bg-peach p-1",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={option.testId}
            onClick={() => onChange(option.id)}
            className={cn(
              "relative rounded-full px-4 py-2 text-sm font-semibold transition-colors cursor-pointer",
              active ? "text-cream" : "text-chocolate hover:text-berry",
            )}
          >
            {active && (
              <motion.span
                layoutId={`tab-pill-${layoutGroupId}`}
                transition={{ type: "spring", stiffness: 360, damping: 30 }}
                className="absolute inset-0 rounded-full bg-chocolate"
              />
            )}
            <span className="relative z-10">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const Tabs = SegmentedControl;
