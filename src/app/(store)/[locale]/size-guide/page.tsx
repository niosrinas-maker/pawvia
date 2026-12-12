import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { SizeCalculator } from "@/components/product/SizeCalculator";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/size-guide",
    title: tMeta("sizeGuideTitle"),
    description: tMeta("sizeGuideDescription"),
  });
}

export default async function SizeGuidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("sizeGuide");

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-[28px] border border-chocolate/10 bg-white p-6 shadow-paw-card sm:p-10 text-start">
        <h1 className="font-display text-3xl font-bold text-chocolate sm:text-4xl">
          {t("pageTitle")}
        </h1>
        <p className="mt-2 text-sm text-chocolate-soft sm:text-base">{t("pageSubtitle")}</p>

        <div className="mt-8">
          <SizeCalculator locale={locale} />
        </div>
      </div>
    </main>
  );
}
