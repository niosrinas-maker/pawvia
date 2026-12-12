import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { MockGatewayClient } from "@/components/checkout/MockGatewayClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/checkout/mock",
    title: tMeta("checkoutMockTitle"),
    description: tMeta("checkoutDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function MockGatewayPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MockGatewayClient />;
}
