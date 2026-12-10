"use client";

import { motion } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { useSafeReducedMotion } from "@/lib/motion";
import { HeroStageContainer } from "@/components/three/HeroStageContainer";

export function HeroSection({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("hero");
  const reduced = useSafeReducedMotion();
  const isRtl = locale === "ar";

  return (
    <section className="relative overflow-hidden bg-paw-pattern pt-8 pb-10 sm:pt-12 sm:pb-14">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Text & CTAs (First in DOM: left in LTR, right in RTL) */}
        <motion.div
          initial={reduced ? false : { opacity: 1, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.35, ease: "easeOut" }}
          className="flex flex-col items-start text-start lg:col-span-6"
        >
          <span className="inline-flex items-center gap-2 rounded-full bg-peach px-4 py-1.5 text-xs font-bold tracking-wide text-chocolate shadow-paw-soft sm:text-sm">
            <Sparkles className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
            <span>{t("eyebrow")}</span>
          </span>

          <h1 className="mt-5 font-display text-4xl font-bold leading-[1.12] tracking-tight text-chocolate sm:text-5xl lg:text-6xl">
            {t("title")}
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-chocolate-soft sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3.5">
            <Link
              href="/shop"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-chocolate px-7 text-base font-semibold text-cream shadow-paw-card transition-all hover:bg-[#3a1d13] active:scale-[0.98]"
            >
              <span>{t("primaryCta")}</span>
              <ArrowRight className="h-4.5 w-4.5 rtl:rotate-180" aria-hidden="true" />
            </Link>

            <Link
              href="/shop/clothing"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-blush px-7 text-base font-semibold text-chocolate shadow-paw-soft transition-all hover:bg-[#ec879a] active:scale-[0.98]"
            >
              <span>{t("secondaryCta")}</span>
            </Link>
          </div>
        </motion.div>

        {/* Interactive 3D Stage (Second in DOM: right in LTR, left in RTL) */}
        <div className="lg:col-span-6">
          <HeroStageContainer isRtl={isRtl} />
        </div>
      </div>
    </section>
  );
}
