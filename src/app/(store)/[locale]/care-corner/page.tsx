import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { getPublishedCareArticles } from "@/lib/supabase/care";
import { CareCornerListClient } from "@/components/care/CareCornerListClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/care-corner",
    title: tMeta("careCornerTitle"),
    description: tMeta("careCornerDescription"),
  });
}

export default async function CareCornerPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("care");
  const articles = await getPublishedCareArticles();

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8 text-start">
      <div className="rounded-[24px] bg-white p-6 shadow-paw-soft sm:p-8">
        <h1 className="font-display text-3xl font-bold text-chocolate sm:text-4xl">
          {t("pageTitle")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-chocolate-soft sm:text-base">
          {t("pageSubtitle")}
        </p>
      </div>

      <CareCornerListClient articles={articles} locale={locale} />
    </main>
  );
}
