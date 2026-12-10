import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { StyleguideClient } from "@/components/styleguide/StyleguideClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "ar" ? "دليل التصميم" : "Styleguide",
    alternates: {
      canonical: `/${locale}/styleguide`,
      languages: {
        en: "/en/styleguide",
        ar: "/ar/styleguide",
      },
    },
  };
}

export default async function StyleguidePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <StyleguideClient locale={locale} />;
}
