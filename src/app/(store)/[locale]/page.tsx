import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildHomeJsonLd, buildStoreMetadata, serializeJsonLd } from "@/lib/seo";
import { getFeaturedCollection } from "@/lib/supabase/collections";
import { getActiveBanner } from "@/lib/supabase/banners";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { getFeaturedProducts } from "@/lib/supabase/products";
import { HeroSection } from "@/components/home/HeroSection";
import { InfoMarquee } from "@/components/home/InfoMarquee";
import { PortalZoomSection } from "@/components/home/PortalZoomSection";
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
  const tMeta = await getTranslations({ locale, namespace: "meta" });

  return buildStoreMetadata({
    locale,
    path: "",
    title: { absolute: tMeta("homeTitle") },
    description: tMeta("homeDescription"),
    usesColocatedOgImage: true,
  });
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [featured, featuredCollection, campaignBanner, counts] = await Promise.all([
    getFeaturedProducts(4),
    getFeaturedCollection(),
    getActiveBanner("campaign"),
    getActiveCatalogCounts(),
  ]);

  const livePaymentsEnabled = isLivePaymentConfigured();
  const homeJsonLd = buildHomeJsonLd(locale);

  return (
    <main>
      {homeJsonLd.map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
        />
      ))}
      <HeroSection locale={locale} />
      <InfoMarquee locale={locale} />
      <PortalZoomSection
        collection={featuredCollection}
        products={featured.products}
        locale={locale}
      />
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
