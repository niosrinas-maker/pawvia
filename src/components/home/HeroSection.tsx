"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { HeroStageContainer } from "@/components/three/HeroStageContainer";

export function HeroSection({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("hero");
  const isRtl = locale === "ar";

  return (
    <section className="relative overflow-hidden bg-paw-pattern pt-1.5 pb-5 sm:pt-10 sm:pb-14">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-4 px-4 sm:gap-8 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Text & CTAs (First in DOM: left in LTR, right in RTL; zero initial opacity/y delay for LCP) */}
        <div className="flex flex-col items-start text-start lg:col-span-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-peach px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-chocolate shadow-paw-soft sm:gap-2 sm:px-4 sm:py-1.5 sm:text-sm">
            <Sparkles className="h-3 w-3 text-blush-deep sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>{t("eyebrow")}</span>
          </span>

          <h1 className="mt-1.5 font-display text-[30px] font-bold leading-[1.1] tracking-tight text-chocolate sm:mt-5 sm:text-5xl lg:text-6xl">
            {t("title")}
          </h1>

          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-chocolate-soft sm:mt-4 sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="mt-4 flex w-full flex-col gap-2.5 sm:mt-7 sm:w-auto sm:flex-row sm:items-center sm:gap-3.5">
            <Link
              href="/shop"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-chocolate px-7 text-base font-semibold text-cream shadow-paw-card transition-colors hover:bg-[#3a1d13] active:scale-[0.98] sm:w-auto sm:min-w-[180px]"
            >
              <span>{t("primaryCta")}</span>
              <ArrowRight className="h-4.5 w-4.5 rtl:rotate-180" aria-hidden="true" />
            </Link>

            <Link
              href="/shop/clothing"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-blush px-7 text-base font-semibold text-chocolate shadow-paw-soft transition-colors hover:bg-[#ec879a] active:scale-[0.98] sm:w-auto sm:min-w-[180px]"
            >
              <span>{t("secondaryCta")}</span>
            </Link>
          </div>
        </div>

        {/* Interactive Stage positioned directly above TrustBar */}
        <div className="lg:col-span-6">
          <HeroStageContainer isRtl={isRtl} locale={locale} />
        </div>
      </div>
    </section>
  );
}
