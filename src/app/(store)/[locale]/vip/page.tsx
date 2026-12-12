import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Gift, Sparkles } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { buildStoreMetadata } from "@/lib/seo";
import { VipReferralTeaser } from "@/components/home/VipReferralTeaser";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/vip",
    title: tMeta("vipTitle"),
    description: tMeta("vipDescription"),
  });
}

export default async function VipPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("vip");

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8 text-start">
      <div className="rounded-[28px] bg-chocolate p-8 text-cream shadow-paw-elevated sm:p-12">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blush px-3.5 py-1 text-xs font-bold text-chocolate">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("eyebrow")}</span>
        </span>
        <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-cream/85 sm:text-base">
          {t("subtitle", {
            code: STORE_CONFIG.vipCouponCode,
            reward: formatKWD(STORE_CONFIG.referralRewardKwd, locale),
          })}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/shop"
            className="inline-flex h-11 items-center rounded-full bg-blush px-6 text-sm font-bold text-chocolate"
          >
            {t("shopCta")}
          </Link>
          <Link
            href="/account"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white/15 px-6 text-sm font-bold text-cream hover:bg-white/25"
          >
            <Gift className="h-4 w-4" aria-hidden="true" />
            <span>{t("inviteCta")}</span>
          </Link>
        </div>
      </div>

      <VipReferralTeaser />
    </main>
  );
}
