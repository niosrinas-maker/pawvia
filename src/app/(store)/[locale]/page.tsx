import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { isLivePaymentConfigured } from "@/lib/payments";
import { getActiveBanner } from "@/lib/supabase/banners";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { getFeaturedProducts } from "@/lib/supabase/products";
import { HeroSection } from "@/components/home/HeroSection";
import { TrustBar } from "@/components/ui/TrustBar";
import { CategoryGrid } from "@/components/home/CategoryGrid";
import { PetStrip } from "@/components/home/PetStrip";
import { FeaturedSection } from "@/components/home/FeaturedSection";
import { CampaignBanner } from "@/components/home/CampaignBanner";
import { CareCornerTeaser } from "@/components/home/CareCornerTeaser";
import { VipReferralTeaser } from "@/components/home/VipReferralTeaser";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    alternates: {
      canonical: `/${locale}`,
      languages: {
        en: "/en",
        ar: "/ar",
      },
    },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [featured, campaignBanner, counts] = await Promise.all([
    getFeaturedProducts(4),
    getActiveBanner("campaign"),
    getActiveCatalogCounts(),
  ]);

  const livePaymentsEnabled = isLivePaymentConfigured();

  return (
    <main>
      <HeroSection locale={locale} />
      <TrustBar locale={locale} livePaymentsEnabled={livePaymentsEnabled} />
      <CategoryGrid counts={counts.categories} />
      <PetStrip counts={counts.pets} />
      <FeaturedSection
        products={featured.products}
        source={featured.source}
        locale={locale}
      />
      <CampaignBanner locale={locale} banner={campaignBanner} />
      <CareCornerTeaser />
      <VipReferralTeaser />
    </main>
  );
}
