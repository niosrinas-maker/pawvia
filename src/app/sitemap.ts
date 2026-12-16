import type { MetadataRoute } from "next";
import { categoryToUrlSlug } from "@/lib/config";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { getSiteUrl } from "@/lib/seo";
import { getPublishedCareArticles } from "@/lib/supabase/care";
import { PET_SLUG_TO_TYPE, VALID_CATEGORIES } from "@/lib/supabase/catalog";
import { getActiveCollections, getCollectionCounts } from "@/lib/supabase/collections";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { ProductWithVariants } from "@/types/db";

function withAlternates(
  siteUrl: string,
  path: string,
  locale: "en" | "ar",
  opts: {
    lastModified: Date;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  },
): MetadataRoute.Sitemap[number] {
  const normalized = path === "" ? "" : path.startsWith("/") ? path : `/${path}`;
  return {
    url: `${siteUrl}/${locale}${normalized}`,
    lastModified: opts.lastModified,
    changeFrequency: opts.changeFrequency,
    priority: opts.priority,
    alternates: {
      languages: {
        en: `${siteUrl}/en${normalized}`,
        ar: `${siteUrl}/ar${normalized}`,
      },
    },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const locales = ["en", "ar"] as const;
  const petSlugs = ["dogs", "cats", "birds", "small-pets"] as const;
  const [counts, articles, collections, collectionCounts] = await Promise.all([
    getActiveCatalogCounts(),
    getPublishedCareArticles(),
    getActiveCollections(),
    getCollectionCounts(),
  ]);
  const fallbackModified = new Date("2026-12-01T00:00:00Z");

  const entries: MetadataRoute.Sitemap = [];

  const staticPaths: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "", changeFrequency: "daily", priority: 1.0 },
    { path: "/shop", changeFrequency: "daily", priority: 0.9 },
    { path: "/size-guide", changeFrequency: "monthly", priority: 0.7 },
    { path: "/care-corner", changeFrequency: "weekly", priority: 0.75 },
    { path: "/vip", changeFrequency: "monthly", priority: 0.7 },
    { path: "/about", changeFrequency: "monthly", priority: 0.6 },
    { path: "/terms", changeFrequency: "monthly", priority: 0.4 },
    { path: "/privacy", changeFrequency: "monthly", priority: 0.4 },
    { path: "/returns", changeFrequency: "monthly", priority: 0.5 },
    { path: "/shipping", changeFrequency: "monthly", priority: 0.5 },
  ];

  for (const locale of locales) {
    for (const sp of staticPaths) {
      entries.push(
        withAlternates(siteUrl, sp.path, locale, {
          lastModified: fallbackModified,
          changeFrequency: sp.changeFrequency,
          priority: sp.priority,
        }),
      );
    }

    for (const art of articles) {
      const artModified = new Date(art.updated_at || art.published_at || art.created_at);
      entries.push(
        withAlternates(siteUrl, `/care-corner/${art.slug}`, locale, {
          lastModified: Number.isNaN(artModified.getTime()) ? fallbackModified : artModified,
          changeFrequency: "monthly",
          priority: 0.7,
        }),
      );
    }

    for (const cat of VALID_CATEGORIES) {
      if ((counts.categories[cat] ?? 0) > 0) {
        const catSlug = categoryToUrlSlug(cat);
        entries.push(
          withAlternates(siteUrl, `/shop/${catSlug}`, locale, {
            lastModified: fallbackModified,
            changeFrequency: "weekly",
            priority: 0.8,
          }),
        );
      }
    }

    for (const pet of petSlugs) {
      const petType = PET_SLUG_TO_TYPE[pet];
      if (petType && (counts.pets[petType] ?? 0) > 0) {
        entries.push(
          withAlternates(siteUrl, `/pets/${pet}`, locale, {
            lastModified: fallbackModified,
            changeFrequency: "weekly",
            priority: 0.8,
          }),
        );
      }
    }

    for (const col of collections) {
      if (!col.href && (collectionCounts[col.slug] ?? 0) > 0) {
        const colModified = new Date(col.updated_at || col.created_at);
        entries.push(
          withAlternates(siteUrl, `/collections/${col.slug}`, locale, {
            lastModified: Number.isNaN(colModified.getTime()) ? fallbackModified : colModified,
            changeFrequency: "weekly",
            priority: 0.8,
          }),
        );
      }
    }
  }

  let productRows = filterLaunchProducts(DEMO_PRODUCTS).map((p) => ({
    slug: p.slug,
    updatedAt: p.updated_at ? new Date(p.updated_at) : fallbackModified,
  }));

  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data } = await supabase
        .from("products")
        .select("slug, tags, images, is_active, updated_at")
        .eq("is_active", true);
      if (data && data.length > 0) {
        const launchRows = filterLaunchProducts(data as unknown as ProductWithVariants[]);
        productRows = launchRows.map((row) => {
          const parsed = row.updated_at ? new Date(row.updated_at) : fallbackModified;
          return {
            slug: row.slug,
            updatedAt: Number.isNaN(parsed.getTime()) ? fallbackModified : parsed,
          };
        });
      }
    } catch {
      // Keep demo slugs fallback
    }
  }

  for (const row of productRows) {
    for (const locale of locales) {
      entries.push(
        withAlternates(siteUrl, `/product/${row.slug}`, locale, {
          lastModified: row.updatedAt,
          changeFrequency: "weekly",
          priority: 0.85,
        }),
      );
    }
  }

  return entries;
}
