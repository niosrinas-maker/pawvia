"use client";

import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  valueDisplay?: string;
}

export function Slider({ label, valueDisplay, id, className, ...props }: SliderProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-chocolate">
        <label htmlFor={id}>{label}</label>
        {valueDisplay && (
          <span className="rounded-full bg-peach px-2.5 py-0.5 text-xs font-bold text-chocolate">
            {valueDisplay}
          </span>
        )}
      </div>
      <input
        id={id}
        type="range"
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-peach accent-chocolate"
        {...props}
      />
    </div>
  );
}
