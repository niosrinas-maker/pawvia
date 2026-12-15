"use client";

import { useEffect } from "react";

/**
 * Tiny IntersectionObserver island pausing CSS marquee tracks when scrolled off-screen.
 */
export function MarqueeObserver({ targetId }: { targetId: string }) {
  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        el.dataset.marqueePaused = entry.isIntersecting ? "false" : "true";
      },
      { threshold: 0.01 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [targetId]);

  return null;
}
