import Image from "next/image";
import type { Metadata } from "next";
import { Clock, FileCheck2, Instagram, MessageCircle, Sparkles } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BRAND_NAME_AR, STORE_CONFIG } from "@/lib/config";
import { getInstagramUrl } from "@/lib/env";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildStoreMetadata } from "@/lib/seo";
import { getStoreSettings } from "@/lib/supabase/settings";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { DeliveryPromiseBlock } from "@/components/ui/DeliveryPromiseBlock";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "aboutPage" });
  return buildStoreMetadata({
    locale,
    path: "/about",
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("aboutPage");
  const isArabic = locale === "ar";
  const brandDisplay = isArabic ? BRAND_NAME_AR : STORE_CONFIG.brandName;
  const whatsappUrl = buildWhatsAppUrl(locale);
  const instagramUrl = getInstagramUrl();
  const licenceNumber = STORE_CONFIG.commercialLicenceNumber;
  const livePaymentsEnabled = isLivePaymentConfigured();
  const storeSettings = await getStoreSettings();

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8 text-start">
      <section className="rounded-[28px] border border-chocolate/10 bg-white p-6 shadow-paw-card sm:p-10">
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-blush bg-peach shadow-paw-soft">
            <Image
              src="/brand/pawvia-logo.jpg"
              alt={brandDisplay}
              fill
              sizes="96px"
              className="object-cover"
            />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3.5 py-1 text-xs font-bold text-chocolate">
              <Sparkles className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
              <span>{t("badge")}</span>
            </span>
            <h1 className="font-display text-3xl font-bold text-chocolate sm:text-4xl">
              {t("title")}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-chocolate-soft sm:text-base">
              {t("lead")}
            </p>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-[20px] bg-cream p-4">
            <p className="flex items-center gap-2 font-display text-sm font-bold text-chocolate">
              <Clock className="h-4 w-4 text-blush-deep" aria-hidden="true" />
              <span>{t("hoursTitle")}</span>
            </p>
            <p className="mt-1.5 text-sm font-semibold text-chocolate-soft">
              {isArabic ? STORE_CONFIG.supportHoursAr : STORE_CONFIG.supportHoursEn}
            </p>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-[20px] bg-cream p-4">
            <p className="font-display text-sm font-bold text-chocolate">{t("whatsappCta")}</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#25D366] px-4 text-xs font-bold text-[#0F2A1A] shadow-paw-soft transition-transform hover:scale-[1.02]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>{t("whatsappCta")}</span>
              </a>

              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-chocolate/15 bg-white px-4 text-xs font-bold text-chocolate hover:bg-peach"
                >
                  <Instagram className="h-4 w-4 text-blush-deep" aria-hidden="true" />
                  <span>{t("instagramCta")}</span>
                </a>
              )}
            </div>
          </div>

          {licenceNumber && (
            <div className="rounded-[20px] bg-cream p-4">
              <p className="flex items-center gap-2 font-display text-sm font-bold text-chocolate">
                <FileCheck2 className="h-4 w-4 text-blush-deep" aria-hidden="true" />
                <span>{t("licenceLabel")}</span>
              </p>
              <p dir="ltr" className="mt-1.5 text-sm font-bold text-chocolate-soft">
                {licenceNumber}
              </p>
            </div>
          )}
        </div>
      </section>

      <DeliveryPromiseBlock
        locale={locale}
        variant="full"
        livePaymentsEnabled={livePaymentsEnabled}
        storeSettings={storeSettings}
      />

      <div className="flex justify-start">
        <Link
          href="/returns"
          className="inline-flex h-11 items-center rounded-full bg-peach px-6 text-sm font-bold text-chocolate hover:bg-blush/40"
        >
          {t("returnsCta")}
        </Link>
      </div>
    </main>
  );
}
