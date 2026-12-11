import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { getLegalMeta } from "@/lib/legal";
import { LegalPageView } from "@/components/layout/LegalPageView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const meta = getLegalMeta("returns", locale);
  return {
    title: meta.title,
    description: meta.description,
    alternates: {
      canonical: `/${locale}/returns`,
      languages: { en: "/en/returns", ar: "/ar/returns" },
    },
  };
}

export default async function ReturnsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPageView docKey="returns" locale={locale} />;
}
