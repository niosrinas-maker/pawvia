import Image from "next/image";
import { ArrowRight, Snowflake } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { BannerRow } from "@/types/db";

export function CampaignBanner({
  locale = "en",
  banner,
}: {
  locale?: string;
  banner?: BannerRow | null;
}) {
  const t = useTranslations("home");
  const isArabic = locale === "ar";
  const title = banner ? (isArabic ? banner.title_ar : banner.title_en) : t("campaignTitle");
  const body = banner
    ? (isArabic ? banner.subtitle_ar : banner.subtitle_en) || t("campaignBody")
    : t("campaignBody");
  const href = banner?.cta_href || "/shop/clothing";

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="relative overflow-hidden rounded-[28px] bg-chocolate p-6 text-cream shadow-paw-elevated sm:p-10 lg:p-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col items-start text-start lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blush px-3.5 py-1 text-xs font-bold text-chocolate">
              <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("campaignBadge")}</span>
            </span>

            <h2 className="mt-4 font-display text-2xl font-bold leading-snug text-cream sm:text-4xl">
              {title}
            </h2>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-cream/85 sm:text-base">
              {body}
            </p>

            <Link
              href={href}
              className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-blush px-6 text-sm font-bold text-chocolate shadow-paw-soft transition-colors hover:bg-[#ec879a]"
            >
              <span>{t("campaignCta")}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-5">
            {banner?.image_url ? (
              <div className="relative col-span-2 aspect-[16/10] overflow-hidden rounded-[20px] border-2 border-white/20">
                <Image
                  src={banner.image_url}
                  alt={title}
                  fill
                  sizes="(max-width: 1024px) 90vw, 40vw"
                  className="object-cover"
                />
              </div>
            ) : (
              <>
                <div className="relative aspect-[4/4.5] overflow-hidden rounded-[20px] border-2 border-white/20">
                  <Image
                    src="/demo/crops/plush-hood-main.webp"
                    alt={title}
                    fill
                    sizes="(max-width: 1024px) 42vw, 20vw"
                    className="object-cover"
                  />
                </div>
                <div className="relative mt-4 aspect-[4/4.5] overflow-hidden rounded-[20px] border-2 border-white/20">
                  <Image
                    src="/demo/crops/nordic-front.webp"
                    alt={t("campaignBadge")}
                    fill
                    sizes="(max-width: 1024px) 42vw, 20vw"
                    className="object-cover"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
