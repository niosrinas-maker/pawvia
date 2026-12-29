"use client";

import Image from "next/image";
import { Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import { PawGlyph } from "@/components/ui/PawviaWordmark";
import { cn } from "@/lib/cn";

interface HeroStageStaticProps {
  pointerOffset?: { x: number; y: number };
  className?: string;
}

export function HeroStageStatic({
  pointerOffset = { x: 0, y: 0 },
  className,
}: HeroStageStaticProps) {
  const t = useTranslations("hero");

  const px = pointerOffset.x * 12;
  const py = pointerOffset.y * 10;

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

      {/* Decorative floating paw prints (GPU CSS keyframes, zero Framer Motion runtime) */}
      <div
        aria-hidden="true"
        style={{ transform: `translate3d(${px * 0.6}px, ${py * 0.6}px, 0)` }}
        className="hero-float-a absolute top-6 end-8 text-blush/70"
      >
        <PawGlyph className="h-8 w-8 sm:h-9 sm:w-9" />
      </div>

      <div
        aria-hidden="true"
        style={{ transform: `translate3d(${-px * 0.5}px, ${py * 0.5}px, 0)` }}
        className="hero-float-b absolute bottom-6 start-8 text-chocolate/20"
      >
        <PawGlyph className="h-7 w-7" />
      </div>

      <div
        aria-hidden="true"
        className="hero-float-a absolute top-12 end-14 text-blush-deep/65"
      >
        <Heart className="h-5 w-5 fill-current sm:h-6 sm:w-6" />
      </div>

      {/* Center Circular Badge & Sweater Showcase (LCP image on mobile renders immediately with preload + fetchPriority="high") */}
      <div
        style={{
          transform: `translate3d(${px}px, ${py}px, 0)`,
        }}
        className="relative z-10 flex items-center justify-center transition-transform duration-150 ease-out"
      >
        <div className="relative mt-5 h-52 w-52 rounded-full border-4 border-white bg-peach p-2 shadow-paw-elevated sm:mt-0 sm:h-68 sm:w-68">
          <div className="relative h-full w-full overflow-hidden rounded-full">
            <Image
              src="/demo/crops/hero-cat.webp"
              alt={t("orbitCard1")}
              fill
              preload
              fetchPriority="high"
              sizes="(max-width: 640px) 208px, 272px"
              className="object-cover object-top"
            />
          </div>

          {/* Orbiting sweater card */}
          <div className="hero-float-b absolute -bottom-2 -end-4 h-20 w-20 overflow-hidden rounded-[16px] border-2 border-white bg-white shadow-paw-card sm:-bottom-3 sm:-end-5 sm:h-28 sm:w-28 sm:rounded-[18px]">
            <Image
              src="/demo/crops/pink-bow-main.webp"
              alt={t("orbitCard2")}
              fill
              sizes="(max-width: 640px) 80px, 112px"
              className="object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
