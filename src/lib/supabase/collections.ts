import { createPublicServerClient } from "@/lib/supabase/server";

export interface FeaturedCollectionData {
  slug: string;
  eyebrowEn: string;
  eyebrowAr: string;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  ctaLabelEn: string;
  ctaLabelAr: string;
  ctaHref: string;
  heroImageUrl: string;
}

const DEFAULT_WINTER_EDIT: FeaturedCollectionData = {
  slug: "winter-edit",
  eyebrowEn: "Seasonal Capsule",
  eyebrowAr: "إصدار الموسم",
  titleEn: "The Winter Edit",
  titleAr: "تشكيلة الشتاء",
  subtitleEn: "Fair Isle knits & plush fleece hoodies tailored for chilly Kuwait evenings.",
  subtitleAr: "كنزات محبوكة دافئة ومعاطف قطيفة مريحة لأمسيات الكويت الباردة.",
  ctaLabelEn: "Shop the Winter Edit",
  ctaLabelAr: "تسوّق تشكيلة الشتاء",
  ctaHref: "/shop/clothing",
  heroImageUrl: "/demo/crops/pink-bow-lifestyle.webp",
};

/**
 * Loads the featured collection from an optional `collections` table if present,
 * falling back cleanly to the Winter Edit demo collection when unavailable.
 */
export async function getFeaturedCollection(): Promise<FeaturedCollectionData> {
  const supabase = createPublicServerClient();
  if (!supabase) return DEFAULT_WINTER_EDIT;

  try {
    const client = supabase as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          eq: (col: string, val: unknown) => {
            limit: (n: number) => Promise<{ data: Array<Record<string, unknown>> | null; error: unknown }>;
          };
        };
      };
    };

    const { data, error } = await client
      .from("collections")
      .select("slug, title_en, title_ar, subtitle_en, subtitle_ar, image_url, cta_href")
      .eq("is_featured", true)
      .limit(1);

    if (error || !data || data.length === 0) {
      return DEFAULT_WINTER_EDIT;
    }

    const row = data[0]!;
    return {
      slug: typeof row.slug === "string" ? row.slug : DEFAULT_WINTER_EDIT.slug,
      eyebrowEn: DEFAULT_WINTER_EDIT.eyebrowEn,
      eyebrowAr: DEFAULT_WINTER_EDIT.eyebrowAr,
      titleEn: typeof row.title_en === "string" ? row.title_en : DEFAULT_WINTER_EDIT.titleEn,
      titleAr: typeof row.title_ar === "string" ? row.title_ar : DEFAULT_WINTER_EDIT.titleAr,
      subtitleEn:
        typeof row.subtitle_en === "string" ? row.subtitle_en : DEFAULT_WINTER_EDIT.subtitleEn,
      subtitleAr:
        typeof row.subtitle_ar === "string" ? row.subtitle_ar : DEFAULT_WINTER_EDIT.subtitleAr,
      ctaLabelEn: DEFAULT_WINTER_EDIT.ctaLabelEn,
      ctaLabelAr: DEFAULT_WINTER_EDIT.ctaLabelAr,
      ctaHref: typeof row.cta_href === "string" ? row.cta_href : DEFAULT_WINTER_EDIT.ctaHref,
      heroImageUrl:
        typeof row.image_url === "string" && row.image_url.trim()
          ? row.image_url
          : DEFAULT_WINTER_EDIT.heroImageUrl,
    };
  } catch {
    return DEFAULT_WINTER_EDIT;
  }
}
