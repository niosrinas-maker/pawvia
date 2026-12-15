"use client";

import type { RefObject } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";

interface PortalZoomFramerDriverProps {
  trackRef: RefObject<HTMLElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
}

/**
 * Dynamically loaded ONLY when CSS `@supports (animation-timeline: view())` is unavailable.
 * Mutates `--portal-progress` directly on the DOM element via ref to keep zero React re-renders.
 */
export default function PortalZoomFramerDriver({
  trackRef,
  stageRef,
}: PortalZoomFramerDriverProps) {
  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ["start end", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    const node = stageRef.current;
    if (!node) return;
    const clamped = Math.max(0, Math.min(1, latest));
    node.style.setProperty("--portal-progress", clamped.toFixed(4));
  });

  return null;
}
