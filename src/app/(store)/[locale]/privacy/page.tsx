import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { getLegalMeta } from "@/lib/legal";
import { buildStoreMetadata } from "@/lib/seo";
import { LegalPageView } from "@/components/layout/LegalPageView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const meta = getLegalMeta("privacy", locale);
  return buildStoreMetadata({
    locale,
    path: "/privacy",
    title: meta.title,
    description: meta.description,
  });
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPageView docKey="privacy" locale={locale} />;
}
