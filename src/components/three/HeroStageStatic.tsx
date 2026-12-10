"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import { PawGlyph } from "@/components/ui/PawviaWordmark";
import { cn } from "@/lib/cn";
import { useSafeReducedMotion } from "@/lib/motion";

interface HeroStageStaticProps {
  pointerOffset?: { x: number; y: number };
  className?: string;
}

export function HeroStageStatic({
  pointerOffset = { x: 0, y: 0 },
  className,
}: HeroStageStaticProps) {
  const t = useTranslations("hero");
  const reduced = useSafeReducedMotion();

  const px = reduced ? 0 : pointerOffset.x * 12;
  const py = reduced ? 0 : pointerOffset.y * 10;

  return (
    <div
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden rounded-[28px]",
        className,
      )}
    >
      {/* Soft peach radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(253,232,228,0.95)_0%,rgba(242,153,169,0.24)_52%,rgba(255,249,243,0)_76%)]"
      />

      {/* Decorative floating paw prints (CSS/Framer fallback) */}
      <motion.div
        aria-hidden="true"
        animate={reduced ? undefined : { y: [-6, 6, -6], rotate: [-8, 4, -8] }}
        transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
        style={{ transform: `translate3d(${px * 0.6}px, ${py * 0.6}px, 0)` }}
        className="absolute top-6 start-8 text-blush/70"
      >
        <PawGlyph className="h-9 w-9" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={reduced ? undefined : { y: [5, -7, 5], rotate: [10, -4, 10] }}
        transition={{ duration: 6.4, repeat: Infinity, ease: "easeInOut" }}
        style={{ transform: `translate3d(${-px * 0.5}px, ${py * 0.5}px, 0)` }}
        className="absolute bottom-8 start-10 text-chocolate/20"
      >
        <PawGlyph className="h-7 w-7" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={reduced ? undefined : { y: [-4, 5, -4], scale: [1, 1.08, 1] }}
        transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
        className="absolute top-10 end-10 text-blush-deep/65"
      >
        <Heart className="h-6 w-6 fill-current" />
      </motion.div>

      {/* Center Circular Badge & Sweater Showcase */}
      <motion.div
        style={{
          transform: `translate3d(${px}px, ${py}px, 0)`,
        }}
        className="relative z-10 flex items-center justify-center"
      >
        <div className="relative h-56 w-56 rounded-full border-4 border-white bg-peach p-2 shadow-paw-elevated sm:h-68 sm:w-68">
          <div className="relative h-full w-full overflow-hidden rounded-full">
            <Image
              src="/demo/nordic-black-cat.jpg"
              alt={t("orbitCard1")}
              fill
              priority
              sizes="(max-width: 640px) 224px, 272px"
              className="object-cover"
            />
          </div>

          {/* Orbiting sweater card */}
          <motion.div
            animate={reduced ? undefined : { y: [-5, 5, -5] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -bottom-3 -end-5 h-24 w-24 overflow-hidden rounded-[18px] border-2 border-white bg-white shadow-paw-card sm:h-28 sm:w-28"
          >
            <Image
              src="/demo/pink-bow-main.jpg"
              alt={t("orbitCard2")}
              fill
              sizes="112px"
              className="object-cover"
            />
          </motion.div>

          {/* Collar-tag pill badge */}
          <motion.div
            animate={reduced ? undefined : { y: [4, -4, 4] }}
            transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-3 -start-4 flex items-center gap-1.5 rounded-full border border-chocolate/10 bg-white px-3.5 py-1.5 shadow-paw-card"
          >
            <PawGlyph className="h-4 w-4 text-blush-deep" />
            <span className="font-display text-xs font-bold text-chocolate">
              {t("orbitCard3")}
            </span>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
