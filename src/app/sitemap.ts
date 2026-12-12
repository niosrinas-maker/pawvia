import type { MetadataRoute } from "next";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { FALLBACK_CARE_ARTICLES } from "@/lib/supabase/care";
import { PET_SLUG_TO_TYPE, VALID_CATEGORIES } from "@/lib/supabase/catalog";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { ProductWithVariants } from "@/types/db";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const locales = ["en", "ar"] as const;
  const petSlugs = ["dogs", "cats", "birds", "small-pets"] as const;
  const counts = await getActiveCatalogCounts();

  const entries: MetadataRoute.Sitemap = [];

  for (const locale of locales) {
    entries.push(
      { url: `${siteUrl}/${locale}`, changeFrequency: "daily", priority: 1.0 },
      { url: `${siteUrl}/${locale}/shop`, changeFrequency: "daily", priority: 0.9 },
      { url: `${siteUrl}/${locale}/size-guide`, changeFrequency: "monthly", priority: 0.7 },
      { url: `${siteUrl}/${locale}/care-corner`, changeFrequency: "weekly", priority: 0.75 },
      { url: `${siteUrl}/${locale}/vip`, changeFrequency: "monthly", priority: 0.7 },
      { url: `${siteUrl}/${locale}/about`, changeFrequency: "monthly", priority: 0.6 },
      { url: `${siteUrl}/${locale}/terms`, changeFrequency: "monthly", priority: 0.4 },
      { url: `${siteUrl}/${locale}/privacy`, changeFrequency: "monthly", priority: 0.4 },
      { url: `${siteUrl}/${locale}/returns`, changeFrequency: "monthly", priority: 0.5 },
      { url: `${siteUrl}/${locale}/shipping`, changeFrequency: "monthly", priority: 0.5 },
    );

    for (const art of FALLBACK_CARE_ARTICLES) {
      entries.push({
        url: `${siteUrl}/${locale}/care-corner/${art.slug}`,
        changeFrequency: "monthly",
        priority: 0.7,
      });
    }

    for (const cat of VALID_CATEGORIES) {
      if ((counts.categories[cat] ?? 0) > 0) {
        entries.push({
          url: `${siteUrl}/${locale}/shop/${cat}`,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }

    for (const pet of petSlugs) {
      const petType = PET_SLUG_TO_TYPE[pet];
      if (petType && (counts.pets[petType] ?? 0) > 0) {
        entries.push({
          url: `${siteUrl}/${locale}/pets/${pet}`,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }
  }

  let productSlugs = filterLaunchProducts(DEMO_PRODUCTS).map((p) => p.slug);
  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data } = await supabase
        .from("products")
        .select("slug, tags, images, is_active")
        .eq("is_active", true);
      if (data && data.length > 0) {
        productSlugs = filterLaunchProducts(data as unknown as ProductWithVariants[]).map(
          (row) => row.slug,
        );
      }
    } catch {
      // Keep demo slugs fallback
    }
  }

  for (const slug of productSlugs) {
    for (const locale of locales) {
      entries.push({
        url: `${siteUrl}/${locale}/product/${slug}`,
        changeFrequency: "weekly",
        priority: 0.85,
      });
    }
  }

  return entries;
}
