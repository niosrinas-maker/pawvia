import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildHomeJsonLd, buildStoreMetadata, serializeJsonLd } from "@/lib/seo";
import {
  getActiveCollections,
  getBundleSpotlightProducts,
  getCollectionCounts,
  getFeaturedCollection,
} from "@/lib/supabase/collections";
import { getFeaturedProducts } from "@/lib/supabase/products";
import { getStoreSettings } from "@/lib/supabase/settings";
import { getActivePetTips } from "@/lib/supabase/tips";
import { HeroSection } from "@/components/home/HeroSection";
import { InfoMarquee } from "@/components/home/InfoMarquee";
import { PortalZoomSection } from "@/components/home/PortalZoomSection";
import { CategoryBento } from "@/components/home/CategoryBento";
import { FeaturedSection } from "@/components/home/FeaturedSection";
import { TrustBar } from "@/components/ui/TrustBar";
import { CareCornerTeaser } from "@/components/home/CareCornerTeaser";
import { VipReferralTeaser } from "@/components/home/VipReferralTeaser";

const BundleSpotlight = dynamic(() =>
  import("@/components/home/BundleSpotlight").then((m) => m.BundleSpotlight),
);
const PetTipsSlider = dynamic(() =>
  import("@/components/home/PetTipsSlider").then((m) => m.PetTipsSlider),
);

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

  const [
    featured,
    featuredCollection,
    collections,
    collectionCounts,
    bundlePairs,
    petTips,
    storeSettings,
  ] = await Promise.all([
    getFeaturedProducts(4),
    getFeaturedCollection(),
    getActiveCollections(),
    getCollectionCounts(),
    getBundleSpotlightProducts(3),
    getActivePetTips(),
    getStoreSettings(),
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
      <HeroSection locale={locale} featuredProduct={featured.products[0] ?? null} />
      <InfoMarquee locale={locale} storeSettings={storeSettings} />
      <div className="pt-8">
        <TrustBar
          locale={locale}
          livePaymentsEnabled={livePaymentsEnabled}
          storeSettings={storeSettings}
        />
      </div>
      <PortalZoomSection
        collection={featuredCollection}
        products={featured.products}
        locale={locale}
      />
      <CategoryBento
        collections={collections}
        counts={collectionCounts}
        locale={locale}
      />
      <FeaturedSection
        products={featured.products}
        source={featured.source}
        locale={locale}
      />
      <BundleSpotlight pairs={bundlePairs} locale={locale} />
      <PetTipsSlider tips={petTips} locale={locale} />
      <CareCornerTeaser />
      <VipReferralTeaser />
    </main>
  );
}
