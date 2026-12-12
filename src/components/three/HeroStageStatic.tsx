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
        className="absolute top-6 end-8 text-blush/70"
      >
        <PawGlyph className="h-8 w-8 sm:h-9 sm:w-9" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={reduced ? undefined : { y: [5, -7, 5], rotate: [10, -4, 10] }}
        transition={{ duration: 6.4, repeat: Infinity, ease: "easeInOut" }}
        style={{ transform: `translate3d(${-px * 0.5}px, ${py * 0.5}px, 0)` }}
        className="absolute bottom-6 start-8 text-chocolate/20"
      >
        <PawGlyph className="h-7 w-7" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={reduced ? undefined : { y: [-4, 5, -4], scale: [1, 1.08, 1] }}
        transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
        className="absolute top-12 end-14 text-blush-deep/65"
      >
        <Heart className="h-5 w-5 fill-current sm:h-6 sm:w-6" />
      </motion.div>

      {/* Center Circular Badge & Sweater Showcase (LCP image renders immediately with priority + fetchPriority="high") */}
      <motion.div
        style={{
          transform: `translate3d(${px}px, ${py}px, 0)`,
        }}
        className="relative z-10 flex items-center justify-center"
      >
        <div className="mt-5 relative h-48 w-48 rounded-full border-4 border-white bg-peach p-2 shadow-paw-elevated sm:mt-0 sm:h-68 sm:w-68">
          <div className="relative h-full w-full overflow-hidden rounded-full">
            <Image
              src="/demo/crops/hero-cat.webp"
              alt={t("orbitCard1")}
              fill
              priority
              fetchPriority="high"
              sizes="(max-width: 640px) 192px, 272px"
              className="object-cover object-top"
            />
          </div>

          {/* Orbiting sweater card */}
          <motion.div
            animate={reduced ? undefined : { y: [-5, 5, -5] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -bottom-2 -end-4 h-20 w-20 overflow-hidden rounded-[16px] border-2 border-white bg-white shadow-paw-card sm:-bottom-3 sm:-end-5 sm:h-28 sm:w-28 sm:rounded-[18px]"
          >
            <Image
              src="/demo/crops/pink-bow-main.webp"
              alt={t("orbitCard2")}
              fill
              sizes="(max-width: 640px) 80px, 112px"
              className="object-cover"
            />
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
