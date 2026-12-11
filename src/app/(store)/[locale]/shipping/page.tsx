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
  const meta = getLegalMeta("shipping", locale);
  return {
    title: meta.title,
    description: meta.description,
    alternates: {
      canonical: `/${locale}/shipping`,
      languages: { en: "/en/shipping", ar: "/ar/shipping" },
    },
  };
}

export default async function ShippingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPageView docKey="shipping" locale={locale} />;
}
