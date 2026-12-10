import type { MetadataRoute } from "next";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { FALLBACK_CARE_ARTICLES } from "@/lib/supabase/care";
import { VALID_CATEGORIES } from "@/lib/supabase/catalog";
import { createPublicServerClient } from "@/lib/supabase/server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const locales = ["en", "ar"] as const;
  const petSlugs = ["dogs", "cats", "birds", "small-pets"];

  const entries: MetadataRoute.Sitemap = [];

  for (const locale of locales) {
    entries.push(
      { url: `${siteUrl}/${locale}`, changeFrequency: "daily", priority: 1.0 },
      { url: `${siteUrl}/${locale}/shop`, changeFrequency: "daily", priority: 0.9 },
      { url: `${siteUrl}/${locale}/size-guide`, changeFrequency: "monthly", priority: 0.7 },
      { url: `${siteUrl}/${locale}/care-corner`, changeFrequency: "weekly", priority: 0.75 },
      { url: `${siteUrl}/${locale}/vip`, changeFrequency: "monthly", priority: 0.7 },
    );

    for (const art of FALLBACK_CARE_ARTICLES) {
      entries.push({
        url: `${siteUrl}/${locale}/care-corner/${art.slug}`,
        changeFrequency: "monthly",
        priority: 0.7,
      });
    }

    for (const cat of VALID_CATEGORIES) {
      entries.push({
        url: `${siteUrl}/${locale}/shop/${cat}`,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    for (const pet of petSlugs) {
      entries.push({
        url: `${siteUrl}/${locale}/pets/${pet}`,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  let productSlugs = DEMO_PRODUCTS.map((p) => p.slug);
  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data } = await supabase.from("products").select("slug").eq("is_active", true);
      if (data && data.length > 0) {
        productSlugs = data.map((row: { slug: string }) => row.slug);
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
