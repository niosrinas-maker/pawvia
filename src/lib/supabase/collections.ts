import { unstable_cache } from "next/cache";
import { DEMO_COLLECTIONS, DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { shouldShowDemoContent } from "@/lib/env";
import { attachProductMedia } from "@/lib/supabase/media";
import { attachRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient } from "@/lib/supabase/server";
import { reconcileExpiredHoldsOnProducts } from "@/lib/supabase/stock";
import type {
  BentoSize,
  CollectionFilter,
  CollectionRow,
  ProductWithVariants,
} from "@/types/db";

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

export interface BundleSpotlightPair {
  product: ProductWithVariants;
  partner: ProductWithVariants;
  discountPercent: number;
}

const DEFAULT_WINTER_EDIT: FeaturedCollectionData = {
  slug: "winter-knitwear",
  eyebrowEn: "Seasonal Capsule",
  eyebrowAr: "إصدار الموسم",
  titleEn: "The Winter Edit",
  titleAr: "تشكيلة الشتاء",
  subtitleEn: "Fair Isle knits & plush fleece hoodies tailored for chilly Kuwait evenings.",
  subtitleAr: "كنزات محبوكة دافئة ومعاطف قطيفة مريحة لأمسيات الكويت الباردة.",
  ctaLabelEn: "Shop the Winter Edit",
  ctaLabelAr: "تسوّق تشكيلة الشتاء",
  ctaHref: "/collections/winter-knitwear",
  heroImageUrl: "/demo/crops/pink-bow-lifestyle.webp",
};

function normalizeBentoSize(raw: unknown): BentoSize {
  if (raw === "hero" || raw === "wide" || raw === "tall" || raw === "small") {
    return raw;
  }
  return "small";
}

function normalizeCollectionFilter(raw: unknown): CollectionFilter {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: CollectionFilter = {};
  if (
    obj.pet_type === "dog" ||
    obj.pet_type === "cat" ||
    obj.pet_type === "bird" ||
    obj.pet_type === "small_pet"
  ) {
    out.pet_type = obj.pet_type;
  }
  if (
    obj.category === "clothing" ||
    obj.category === "collars_leashes" ||
    obj.category === "toys" ||
    obj.category === "bowls_feeders" ||
    obj.category === "beds_grooming" ||
    obj.category === "accessories"
  ) {
    out.category = obj.category;
  }
  if (typeof obj.tag === "string" && obj.tag.trim()) {
    out.tag = obj.tag.trim();
  }
  return out;
}

export function doesProductMatchCollectionFilter(
  product: ProductWithVariants,
  filter: CollectionFilter,
): boolean {
  if (filter.category && product.category !== filter.category) {
    return false;
  }
  if (filter.pet_type && !product.pet_types.includes(filter.pet_type)) {
    return false;
  }
  if (filter.tag && !product.tags.includes(filter.tag)) {
    return false;
  }
  return true;
}

export function hasInStockVariant(product: ProductWithVariants): boolean {
  const variants = product.product_variants ?? [];
  if (variants.length === 0) return false;
  return variants.some((v) => v.stock_qty > 0);
}

export function computeCollectionCounts(
  collections: CollectionRow[],
  products: ProductWithVariants[],
  showDemo = shouldShowDemoContent(),
): Record<string, number> {
  const visible = filterLaunchProducts(products, showDemo).filter(hasInStockVariant);
  const counts: Record<string, number> = {};
  for (const col of collections) {
    if (!col.is_active) continue;
    counts[col.slug] = visible.filter((p) =>
      doesProductMatchCollectionFilter(p, col.filter),
    ).length;
  }
  return counts;
}

function mapCollectionRow(row: Record<string, unknown>): CollectionRow {
  return {
    id: typeof row.id === "string" ? row.id : crypto.randomUUID(),
    slug: typeof row.slug === "string" ? row.slug : "",
    title_en: typeof row.title_en === "string" ? row.title_en : "",
    title_ar: typeof row.title_ar === "string" ? row.title_ar : "",
    hook_en:
      typeof row.hook_en === "string"
        ? row.hook_en
        : typeof row.subtitle_en === "string"
          ? row.subtitle_en
          : "",
    hook_ar:
      typeof row.hook_ar === "string"
        ? row.hook_ar
        : typeof row.subtitle_ar === "string"
          ? row.subtitle_ar
          : "",
    image_url: typeof row.image_url === "string" && row.image_url.trim() ? row.image_url : null,
    filter: normalizeCollectionFilter(row.filter),
    href: typeof row.href === "string" && row.href.trim() ? row.href : null,
    bento_size: normalizeBentoSize(row.bento_size),
    sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
    is_active: row.is_active !== false,
    created_at: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
    updated_at: typeof row.updated_at === "string" ? row.updated_at : new Date().toISOString(),
  };
}

async function fetchActiveCollectionsUncached(): Promise<CollectionRow[]> {
  const supabase = createPublicServerClient();
  if (!supabase) return DEMO_COLLECTIONS;

  try {
    const { data, error } = await supabase
      .from("collections")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return DEMO_COLLECTIONS;
    }

    return data.map((row) => mapCollectionRow(row as unknown as Record<string, unknown>));
  } catch {
    return DEMO_COLLECTIONS;
  }
}

const getCachedCollections = unstable_cache(
  async () => fetchActiveCollectionsUncached(),
  ["active-collections"],
  { revalidate: 300, tags: ["collection-counts", "catalog-counts"] },
);

export async function getActiveCollections(): Promise<CollectionRow[]> {
  return getCachedCollections();
}

export async function getCollectionBySlug(slug: string): Promise<CollectionRow | null> {
  const collections = await getActiveCollections();
  return collections.find((c) => c.slug === slug) ?? null;
}

async function fetchCollectionCountsUncached(
  showDemo: boolean,
): Promise<Record<string, number>> {
  const collections = await fetchActiveCollectionsUncached();
  const supabase = createPublicServerClient();

  if (supabase) {
    try {
      // When showDemo is true, or when real non-demo products exist in Supabase,
      // prefer the authoritative SECURITY DEFINER SQL RPC (handles expired holds too).
      const [rpcRes, prodRes] = await Promise.all([
        supabase.rpc("collection_counts"),
        supabase
          .from("products")
          .select("*, product_variants(*)")
          .eq("is_active", true),
      ]);

      const dbProducts = (prodRes.data ?? []) as unknown as ProductWithVariants[];
      const hasOnlyPlaceholderDemo =
        !showDemo &&
        dbProducts.length > 0 &&
        dbProducts.every((p) => p.tags.includes("demo"));

      if (!rpcRes.error && Array.isArray(rpcRes.data) && !hasOnlyPlaceholderDemo) {
        const rpcCounts: Record<string, number> = {};
        for (const row of rpcRes.data) {
          if (row && typeof row.slug === "string" && typeof row.product_count === "number") {
            rpcCounts[row.slug] = row.product_count;
          }
        }
        return rpcCounts;
      }

      if (dbProducts.length > 0) {
        const stockAware = await reconcileExpiredHoldsOnProducts(dbProducts);
        return computeCollectionCounts(collections, stockAware, showDemo);
      }
    } catch {
      // Fall back to demo counts cleanly
    }
  }

  return computeCollectionCounts(collections, DEMO_PRODUCTS, showDemo);
}

const getCachedCollectionCountsByDemo = unstable_cache(
  async (showDemo: boolean) => fetchCollectionCountsUncached(showDemo),
  ["collection-counts-rpc"],
  { revalidate: 300, tags: ["collection-counts", "catalog-counts"] },
);

export async function getCollectionCounts(): Promise<Record<string, number>> {
  return getCachedCollectionCountsByDemo(shouldShowDemoContent());
}

/**
 * Loads the featured collection from `collections` (preferring winter-knitwear),
 * falling back cleanly to the Winter Edit demo collection when unavailable.
 */
export async function getFeaturedCollection(): Promise<FeaturedCollectionData> {
  const collections = await getActiveCollections();
  const winterCol =
    collections.find((c) => c.slug === "winter-edit" || c.slug === "winter-knitwear") ??
    collections.find((c) => c.filter.tag === "winter");

  if (!winterCol) {
    return DEFAULT_WINTER_EDIT;
  }

  return {
    slug: winterCol.slug,
    eyebrowEn: DEFAULT_WINTER_EDIT.eyebrowEn,
    eyebrowAr: DEFAULT_WINTER_EDIT.eyebrowAr,
    titleEn: winterCol.title_en || DEFAULT_WINTER_EDIT.titleEn,
    titleAr: winterCol.title_ar || DEFAULT_WINTER_EDIT.titleAr,
    subtitleEn: winterCol.hook_en || DEFAULT_WINTER_EDIT.subtitleEn,
    subtitleAr: winterCol.hook_ar || DEFAULT_WINTER_EDIT.subtitleAr,
    ctaLabelEn: DEFAULT_WINTER_EDIT.ctaLabelEn,
    ctaLabelAr: DEFAULT_WINTER_EDIT.ctaLabelAr,
    ctaHref: winterCol.href || `/collections/${winterCol.slug}`,
    heroImageUrl: winterCol.image_url || DEFAULT_WINTER_EDIT.heroImageUrl,
  };
}

function buildBundlePairsFromList(
  allProducts: ProductWithVariants[],
  showDemo: boolean,
  limit: number,
): BundleSpotlightPair[] {
  const visible = filterLaunchProducts(allProducts, showDemo);
  const byId = new Map(visible.map((p) => [p.id, p]));
  const pairs: BundleSpotlightPair[] = [];

  for (const product of visible) {
    if (!product.bundle_spotlight) continue;
    const partnerId = (product.bundle_with ?? []).find((id) => byId.has(id));
    if (!partnerId) continue;
    const partner = byId.get(partnerId);
    if (!partner) continue;

    pairs.push({
      product,
      partner,
      discountPercent: product.bundle_discount_percent || 15,
    });
    if (pairs.length >= limit) break;
  }

  return pairs;
}

async function fetchBundleSpotlightUncached(
  limit: number,
  showDemo: boolean,
): Promise<BundleSpotlightPair[]> {
  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("*, product_variants(*)")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (!error && data && data.length > 0) {
        const rows = data as unknown as ProductWithVariants[];
        const pairs = buildBundlePairsFromList(rows, showDemo, limit);
        if (pairs.length > 0) {
          const allReferenced = pairs.flatMap((pair) => [pair.product, pair.partner]);
          const [withRatings, withMedia, withStock] = await Promise.all([
            attachRatingSummaries(allReferenced),
            attachProductMedia(allReferenced),
            reconcileExpiredHoldsOnProducts(allReferenced),
          ]);
          const ratingMap = new Map(withRatings.map((p) => [p.id, p.rating_summary]));
          const mediaMap = new Map(withMedia.map((p) => [p.id, p.product_media]));
          const stockMap = new Map(withStock.map((p) => [p.id, p.product_variants]));

          return pairs.map((pair) => ({
            ...pair,
            product: {
              ...pair.product,
              rating_summary: ratingMap.get(pair.product.id) ?? null,
              product_media: mediaMap.get(pair.product.id) ?? [],
              product_variants: stockMap.get(pair.product.id) ?? pair.product.product_variants,
            },
            partner: {
              ...pair.partner,
              rating_summary: ratingMap.get(pair.partner.id) ?? null,
              product_media: mediaMap.get(pair.partner.id) ?? [],
              product_variants: stockMap.get(pair.partner.id) ?? pair.partner.product_variants,
            },
          }));
        }
        return [];
      }
    } catch {
      // Fallback to demo bundles
    }
  }

  return buildBundlePairsFromList(DEMO_PRODUCTS, showDemo, limit);
}

const getCachedBundleSpotlight = unstable_cache(
  async (limit: number, showDemo: boolean) => fetchBundleSpotlightUncached(limit, showDemo),
  ["bundle-spotlight-pairs"],
  { revalidate: 300, tags: ["collection-counts", "catalog-counts"] },
);

export async function getBundleSpotlightProducts(limit = 3): Promise<BundleSpotlightPair[]> {
  return getCachedBundleSpotlight(limit, shouldShowDemoContent());
}
