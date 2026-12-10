"use client";

import { create } from "zustand";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSafeReducedMotion } from "@/lib/motion";

export type ToastTone = "success" | "warning" | "error" | "info";

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastStore {
  toasts: ToastItem[];
  push: (message: string, tone?: ToastTone) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  push: (message, tone = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 3400);
  },
  dismiss: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export function useToast() {
  const push = useToastStore((s) => s.push);
  return { toast: push };
}

export function ToastViewport() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  const reduced = useSafeReducedMotion();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 end-4 z-50 flex flex-col gap-2 sm:bottom-6 sm:end-6"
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
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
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
