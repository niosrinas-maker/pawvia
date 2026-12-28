"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import type { BannerRow, StoreSettingsBundle } from "@/types/db";

export function AnnouncementBar({
  locale,
  banner,
  storeSettings,
}: {
  locale: AppLocale | string;
  banner?: BannerRow | null;
  storeSettings?: StoreSettingsBundle;
}) {
  const pathname = usePathname();
  const t = useTranslations("common");
  const [hiddenOnScroll, setHiddenOnScroll] = useState(false);

  const isHome = pathname === "/" || pathname === "";

  useEffect(() => {
    if (isHome) return;
    const onScroll = () => {
      setHiddenOnScroll(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isHome]);

  if (isHome) {
    return null;
  }

  const formattedThreshold = formatKWD(
    storeSettings?.delivery.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd,
    locale,
  );
  const customText = banner
    ? locale === "ar"
      ? banner.title_ar
      : banner.title_en
    : null;

  return (
    <div
      data-testid="announcement-bar"
      className={cn(
        "overflow-hidden bg-chocolate px-3 text-center text-[11px] font-semibold leading-tight text-cream transition-all duration-200 sm:px-4 sm:text-xs",
        hiddenOnScroll ? "max-h-0 py-0 opacity-0" : "max-h-9 py-1 sm:py-1.5 opacity-100",
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-1.5">
        <Sparkles className="h-3 w-3 shrink-0 text-blush sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        {customText ? (
          banner?.cta_href ? (
            <Link href={banner.cta_href} className="truncate hover:underline">
              {customText}
            </Link>
          ) : (
            <span className="truncate">{customText}</span>
          )
        ) : (
          <span className="truncate">{t("announcement", { amount: formattedThreshold })}</span>
        )}
      </div>
    </div>
  );
}
