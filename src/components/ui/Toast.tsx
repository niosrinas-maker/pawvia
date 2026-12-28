"use client";

import Link from "next/link";
import { create } from "zustand";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSafeReducedMotion } from "@/lib/motion";

export type ToastTone = "success" | "warning" | "error" | "info";

export interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastStore {
  toasts: ToastItem[];
  push: (message: string, tone?: ToastTone, action?: ToastAction) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  push: (message, tone = "success", action) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, message, tone, action }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, action ? 6500 : 3400);
  },
  dismiss: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export function useToast() {
  const push = useToastStore((s) => s.push);
  return { toast: push };
}

export function ToastViewport({ closeLabel = "Close" }: { closeLabel?: string }) {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  const reduced = useSafeReducedMotion();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 end-4 z-50 flex flex-col gap-2 sm:bottom-20 sm:end-6"
    >
      <AnimatePresence>
        {toasts.map((item) => {
          const Icon =
            item.tone === "error"
              ? AlertCircle
              : item.tone === "info"
                ? Info
                : CheckCircle2;

          return (
            <motion.div
              key={item.id}
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
              className={cn(
                "pointer-events-auto flex items-center gap-3 rounded-full border px-4 py-2.5 text-sm font-semibold shadow-paw-elevated",
                item.tone === "error"
                  ? "border-danger/30 bg-white text-danger"
                  : item.tone === "warning"
                    ? "border-warning/40 bg-white text-chocolate"
                    : "border-chocolate/10 bg-chocolate text-cream",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.message}</span>
              {item.action?.href ? (
                <Link
                  href={item.action.href}
                  onClick={() => {
                    item.action?.onClick?.();
                    dismiss(item.id);
                  }}
                  className="rounded-full bg-cream/15 px-2.5 py-0.5 text-xs font-bold underline underline-offset-2 hover:bg-cream/25"
                >
                  {item.action.label}
                </Link>
              ) : item.action ? (
                <button
                  type="button"
                  onClick={() => {
                    item.action?.onClick?.();
                    dismiss(item.id);
                  }}
                  className="rounded-full bg-cream/15 px-2.5 py-0.5 text-xs font-bold underline underline-offset-2 hover:bg-cream/25 cursor-pointer"
                >
                  {item.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={closeLabel}
                className="ms-1 rounded-full p-1 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
