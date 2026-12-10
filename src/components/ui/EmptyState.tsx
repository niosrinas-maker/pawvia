import type { ReactNode } from "react";
import { PawGlyph } from "@/components/ui/PawviaWordmark";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[24px] border border-chocolate/10 bg-white px-6 py-12 text-center shadow-paw-soft",
        className,
      )}
    >
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-peach text-blush-deep">
        <PawGlyph className="h-8 w-8" />
      </div>
      <h3 className="font-display text-xl font-bold text-chocolate">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-chocolate-soft">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
