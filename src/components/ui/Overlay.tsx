"use client";

import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useSafeReducedMotion } from "@/lib/motion";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface BaseOverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel?: string;
  children: ReactNode;
}

export function Modal({ open, onClose, title, closeLabel = "Close", children }: BaseOverlayProps) {
  const reduced = useSafeReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            className="fixed inset-0 bg-chocolate/40 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
            className="relative z-10 w-full max-w-lg rounded-[24px] bg-white p-6 shadow-paw-elevated"
          >
            <div className="flex items-center justify-between gap-4 border-b border-chocolate/10 pb-3">
              <h2 className="font-display text-lg font-bold text-chocolate text-start">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-peach text-chocolate transition-colors hover:bg-blush/50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface DrawerProps extends BaseOverlayProps {
  side?: "start" | "end";
  isRtl?: boolean;
}

export function Drawer({
  open,
  onClose,
  title,
  closeLabel = "Close",
  side = "start",
  isRtl = false,
  children,
}: DrawerProps) {
  const reduced = useSafeReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const visualRight = (side === "end" && !isRtl) || (side === "start" && isRtl);
  const slideOffset = visualRight ? 320 : -320;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            className="fixed inset-0 bg-chocolate/40 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            data-side={side}
            data-slide-offset={slideOffset}
            initial={reduced ? { opacity: 1 } : { x: slideOffset }}
            animate={{ x: 0 }}
            exit={reduced ? { opacity: 0 } : { x: slideOffset }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className={cn(
              "relative z-10 flex h-full w-80 max-w-[88vw] flex-col bg-cream p-5 shadow-paw-elevated",
              side === "end" ? "ms-auto" : "me-auto",
            )}
          >
            <div className="flex items-center justify-between gap-3 border-b border-chocolate/10 pb-3">
              <h2 className="font-display text-lg font-bold text-chocolate text-start">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function BottomSheet({
  open,
  onClose,
  title,
  closeLabel = "Close",
  children,
}: BaseOverlayProps) {
  const reduced = useSafeReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            className="fixed inset-0 bg-chocolate/40"
            onClick={onClose}
          />
          <motion.div
            initial={reduced ? { opacity: 1 } : { y: "100%" }}
            animate={{ y: 0 }}
            exit={reduced ? { opacity: 0 } : { y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="relative z-10 max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-[24px] bg-white p-6 shadow-paw-elevated"
          >
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-chocolate/20" />
            <div className="flex items-center justify-between gap-3 border-b border-chocolate/10 pb-3">
              <h2 className="font-display text-lg font-bold text-chocolate text-start">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
