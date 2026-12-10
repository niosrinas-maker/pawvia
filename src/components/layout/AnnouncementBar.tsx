import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import type { BannerRow } from "@/types/db";

export function AnnouncementBar({
  locale,
  banner,
}: {
  locale: AppLocale | string;
  banner?: BannerRow | null;
}) {
  const t = useTranslations("common");
  const formattedThreshold = formatKWD(STORE_CONFIG.freeDeliveryThresholdKwd, locale);
  const customText = banner
    ? locale === "ar"
      ? banner.title_ar
      : banner.title_en
    : null;

  return (
    <div className="bg-chocolate px-4 py-2 text-center text-xs font-semibold text-cream sm:text-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-blush" aria-hidden="true" />
        {customText ? (
          banner?.cta_href ? (
            <Link href={banner.cta_href} className="hover:underline">
              {customText}
            </Link>
          ) : (
            <span>{customText}</span>
          )
        ) : (
          <span>{t("announcement", { amount: formattedThreshold })}</span>
        )}
      </div>
    </div>
  );
}
