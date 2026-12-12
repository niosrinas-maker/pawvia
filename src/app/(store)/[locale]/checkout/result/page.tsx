import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { CheckoutResultClient } from "@/components/checkout/CheckoutResultClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/checkout/result",
    title: tMeta("checkoutResultTitle"),
    description: tMeta("checkoutDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function CheckoutResultPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CheckoutResultClient />;
}
