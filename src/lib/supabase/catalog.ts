import { cache } from "react";
import { unstable_cache } from "next/cache";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { shouldShowDemoContent } from "@/lib/env";
import { doesProductFitParam } from "@/lib/size-finder";
import { attachProductMedia } from "@/lib/supabase/media";
import { attachRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient } from "@/lib/supabase/server";
import { reconcileExpiredHoldsOnProducts } from "@/lib/supabase/stock";
import type { PetType, ProductCategory, ProductSize, ProductWithVariants } from "@/types/db";

export type CatalogSort = "featured" | "newest" | "price_asc" | "price_desc" | "best_sellers";

export interface CatalogFilters {
  category?: ProductCategory;
  pet?: PetType;
  tag?: string;
  fits?: string;
  size?: ProductSize;
  color?: string;
  minPrice?: number;
  maxPrice?: number;
  onlyNew?: boolean;
  onlyBestSeller?: boolean;
  onlySale?: boolean;
  q?: string;
  sort?: CatalogSort;
  page?: number;
  limit?: number;
  showDemo?: boolean;
}

export interface CatalogQueryResult {
  products: ProductWithVariants[];
  totalCount: number;
  hasMore: boolean;
  availableColors: Array<{ name: string; hex: string }>;
  maxCatalogPriceKwd?: number;
  source: "supabase" | "demo";
}

export const PET_SLUG_TO_TYPE: Record<string, PetType> = {
  dogs: "dog",
  cats: "cat",
  birds: "bird",
  "small-pets": "small_pet",
};

export const VALID_CATEGORIES: ProductCategory[] = [
  "clothing",
  "collars_leashes",
  "toys",
  "bowls_feeders",
  "beds_grooming",
  "accessories",
];

function effectivePrice(p: ProductWithVariants): number {
  return typeof p.sale_price_kwd === "number" && p.sale_price_kwd < p.price_kwd
    ? p.sale_price_kwd
    : p.price_kwd;
}

function collectColors(products: ProductWithVariants[]): Array<{ name: string; hex: string }> {
  const map = new Map<string, { name: string; hex: string }>();
  for (const product of products) {
    for (const v of product.product_variants ?? []) {
      if (!map.has(v.color_hex.toLowerCase())) {
        map.set(v.color_hex.toLowerCase(), { name: v.color_name, hex: v.color_hex });
      }
    }
  }
  return Array.from(map.values());
}

export function applyCatalogFiltersInMemory(
  allProducts: ProductWithVariants[],
  filters: CatalogFilters,
): CatalogQueryResult {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.max(1, Math.min(24, filters.limit ?? 8));
  const query = filters.q?.trim().toLowerCase() ?? "";

  let filtered = filterLaunchProducts(allProducts, filters.showDemo);

  if (filters.category) {
    filtered = filtered.filter((p) => p.category === filters.category);
  }
  if (filters.pet) {
    const pet = filters.pet;
    filtered = filtered.filter((p) => p.pet_types.includes(pet));
  }
  if (filters.tag) {
    const targetTag = filters.tag;
    filtered = filtered.filter((p) => p.tags.includes(targetTag));
  }
  if (filters.size) {
    const targetSize = filters.size;
    filtered = filtered.filter((p) =>
      p.product_variants.some((v) => v.size === targetSize && v.stock_qty > 0),
    );
  }
  if (filters.fits) {
    const fitsTarget = filters.fits;
    filtered = filtered.filter((p) => doesProductFitParam(p, fitsTarget));
  }
  if (filters.color) {
    const targetColor = filters.color.toLowerCase();
    filtered = filtered.filter((p) =>
      p.product_variants.some((v) => v.color_hex.toLowerCase() === targetColor),
    );
  }
  if (typeof filters.minPrice === "number") {
    const minP = filters.minPrice;
    filtered = filtered.filter((p) => effectivePrice(p) >= minP);
  }
  if (typeof filters.maxPrice === "number") {
    const maxP = filters.maxPrice;
    filtered = filtered.filter((p) => effectivePrice(p) <= maxP);
  }
  if (filters.onlyNew) {
    filtered = filtered.filter((p) => p.is_new);
  }
  if (filters.onlyBestSeller) {
    filtered = filtered.filter((p) => p.is_best_seller);
  }
  if (filters.onlySale) {
    filtered = filtered.filter(
      (p) => typeof p.sale_price_kwd === "number" && p.sale_price_kwd < p.price_kwd,
    );
  }
  if (query) {
    filtered = filtered.filter(
      (p) =>
        p.name_en.toLowerCase().includes(query) ||
        p.name_ar.toLowerCase().includes(query) ||
        p.description_en.toLowerCase().includes(query) ||
        p.description_ar.toLowerCase().includes(query) ||
        p.tags.some((tag) => tag.toLowerCase().includes(query)),
    );
  }

  const sort = filters.sort ?? "featured";
  const sorted = [...filtered].sort((a, b) => {
    switch (sort) {
      case "newest":
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case "price_asc":
        return effectivePrice(a) - effectivePrice(b);
      case "price_desc":
        return effectivePrice(b) - effectivePrice(a);
      case "best_sellers":
        return Number(b.is_best_seller) - Number(a.is_best_seller);
      case "featured":
      default:
        return Number(b.is_featured) - Number(a.is_featured);
    }
  });

  const visibleAll = filterLaunchProducts(allProducts, filters.showDemo);
  const highestPrice = visibleAll.reduce(
    (max, item) => Math.max(max, effectivePrice(item), item.price_kwd),
    0,
  );
  const maxCatalogPriceKwd = Math.max(25, Math.ceil(highestPrice / 5) * 5);
  const start = (page - 1) * limit;
  const paged = sorted.slice(start, start + limit);

  return {
    products: paged,
    totalCount: sorted.length,
    hasMore: start + paged.length < sorted.length,
    availableColors: collectColors(visibleAll),
    maxCatalogPriceKwd,
    source: "demo",
  };
}

async function fetchCatalogProductsUncached(
  filters: CatalogFilters,
): Promise<CatalogQueryResult> {
  const supabase = createPublicServerClient();
  if (!supabase) {
    return applyCatalogFiltersInMemory(DEMO_PRODUCTS, filters);
  }

  try {
    let queryBuilder = supabase
      .from("products")
      .select("*, product_variants(*)")
      .eq("is_active", true);

    if (filters.category) {
      queryBuilder = queryBuilder.eq("category", filters.category);
    }
    if (filters.pet) {
      queryBuilder = queryBuilder.contains("pet_types", [filters.pet]);
    }
    if (filters.tag) {
      queryBuilder = queryBuilder.contains("tags", [filters.tag]);
    }
    if (filters.onlyNew) {
      queryBuilder = queryBuilder.eq("is_new", true);
    }
    if (filters.onlyBestSeller) {
      queryBuilder = queryBuilder.eq("is_best_seller", true);
    }
    if (filters.onlySale) {
      queryBuilder = queryBuilder.not("sale_price_kwd", "is", null);
    }

    const { data, error } = await queryBuilder.order("created_at", { ascending: false });

    if (error || !data || data.length === 0) {
      // Fallback to demo catalog when database has no products yet
      const fallback = applyCatalogFiltersInMemory(DEMO_PRODUCTS, filters);
      return fallback;
    }

    const rows = data as unknown as ProductWithVariants[];
    const result = applyCatalogFiltersInMemory(rows, filters);
    const [enrichedProducts, withMedia] = await Promise.all([
      attachRatingSummaries(result.products),
      attachProductMedia(result.products),
    ]);
    const mediaById = new Map(withMedia.map((p) => [p.id, p]));
    return {
      ...result,
      products: enrichedProducts.map((p) => {
        const enrichedMedia = mediaById.get(p.id);
        return {
          ...p,
          key_spec_en: enrichedMedia?.key_spec_en ?? p.key_spec_en,
          key_spec_ar: enrichedMedia?.key_spec_ar ?? p.key_spec_ar,
          bundle_spotlight: enrichedMedia?.bundle_spotlight ?? p.bundle_spotlight,
          product_media: enrichedMedia?.product_media ?? [],
        };
      }),
      source: "supabase",
    };
  } catch {
    return applyCatalogFiltersInMemory(DEMO_PRODUCTS, filters);
  }
}

const getCachedCatalogQuery = unstable_cache(
  async (serializedFilters: string) => {
    const parsed = JSON.parse(serializedFilters) as CatalogFilters;
    return fetchCatalogProductsUncached(parsed);
  },
  ["catalog-products-query"],
  { revalidate: 60, tags: ["catalog-counts"] },
);

export async function queryCatalogProducts(
  filters: CatalogFilters,
): Promise<CatalogQueryResult> {
  const resolved: CatalogFilters = {
    ...filters,
    showDemo: filters.showDemo ?? shouldShowDemoContent(),
  };
  const cached = await getCachedCatalogQuery(JSON.stringify(resolved));
  if (cached.source !== "supabase") {
    return cached;
  }
  const products = await reconcileExpiredHoldsOnProducts(cached.products);
  return { ...cached, products };
}

async function fetchProductBySlugUncached(
  slug: string,
  showDemo: boolean,
): Promise<{
  product: ProductWithVariants | null;
  bundlePartners: ProductWithVariants[];
  relatedProducts: ProductWithVariants[];
  source: "supabase" | "demo";
}> {
  const supabase = createPublicServerClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("*, product_variants(*)")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();

      if (!error && data) {
        const visibleProducts = filterLaunchProducts(
          [data as unknown as ProductWithVariants],
          showDemo,
        );
        const rawProduct = visibleProducts[0] ?? null;
        if (!rawProduct) {
          return { product: null, bundlePartners: [], relatedProducts: [], source: "supabase" };
        }
        const bundleIds = rawProduct.bundle_with ?? [];

        const [bundleRes, relatedRes] = await Promise.all([
          bundleIds.length > 0
            ? supabase
                .from("products")
                .select("*, product_variants(*)")
                .in("id", bundleIds)
                .eq("is_active", true)
            : Promise.resolve({ data: [] as unknown[] }),
          supabase
            .from("products")
            .select("*, product_variants(*)")
            .eq("is_active", true)
            .eq("category", rawProduct.category)
            .neq("id", rawProduct.id)
            .limit(4),
        ]);

        const bundlePartners = filterLaunchProducts(
          (bundleRes.data ?? []) as unknown as ProductWithVariants[],
          showDemo,
        );
        const relatedProducts = filterLaunchProducts(
          (relatedRes.data ?? []) as unknown as ProductWithVariants[],
          showDemo,
        );
        const [enriched, withMedia] = await Promise.all([
          attachRatingSummaries([
            rawProduct,
            ...bundlePartners,
            ...relatedProducts,
          ]),
          attachProductMedia([
            rawProduct,
            ...bundlePartners,
            ...relatedProducts,
          ]),
        ]);
        const mediaById = new Map(withMedia.map((p) => [p.id, p]));
        const withMergedMedia = enriched.map((p) => {
          const enrichedMedia = mediaById.get(p.id);
          return {
            ...p,
            key_spec_en: enrichedMedia?.key_spec_en ?? p.key_spec_en,
            key_spec_ar: enrichedMedia?.key_spec_ar ?? p.key_spec_ar,
            bundle_spotlight: enrichedMedia?.bundle_spotlight ?? p.bundle_spotlight,
            product_media: enrichedMedia?.product_media ?? [],
          };
        });

        return {
          product: withMergedMedia[0] ?? rawProduct,
          bundlePartners: withMergedMedia.slice(1, 1 + bundlePartners.length),
          relatedProducts: withMergedMedia.slice(1 + bundlePartners.length),
          source: "supabase",
        };
      }
    } catch {
      // Fall through to demo catalog
    }
  }

  const visibleDemo = filterLaunchProducts(DEMO_PRODUCTS, showDemo);
  const product = visibleDemo.find((p) => p.slug === slug) ?? null;
  if (!product) {
    return { product: null, bundlePartners: [], relatedProducts: [], source: "demo" };
  }

  const bundlePartners = visibleDemo.filter((p) => product.bundle_with.includes(p.id));
  const relatedProducts = visibleDemo
    .filter((p) => p.id !== product.id && (p.category === product.category || p.is_featured))
    .slice(0, 4);

  return {
    product,
    bundlePartners,
    relatedProducts,
    source: "demo",
  };
}

const getCachedProductBySlug = unstable_cache(
  async (slug: string, showDemo: boolean) => fetchProductBySlugUncached(slug, showDemo),
  ["product-by-slug"],
  { revalidate: 60, tags: ["catalog-counts"] },
);

/**
 * In-request deduplicated product metadata loader (NO live stock RPC).
 * Safe for generateMetadata() and as the shared base for ProductDetailPage.
 * Never caches customer-specific data.
 */
export const getProductMetadataBySlug = cache(
  async (
    slug: string,
  ): Promise<{
    product: ProductWithVariants | null;
    bundlePartners: ProductWithVariants[];
    relatedProducts: ProductWithVariants[];
    source: "supabase" | "demo";
  }> => getCachedProductBySlug(slug, shouldShowDemoContent()),
);

/**
 * Full PDP loader overlaying live effective variant stock (ignoring expired holds).
 * Wrapped in React.cache() so duplicate calls within a single request share one RPC.
 */
export const getProductBySlug = cache(
  async (
    slug: string,
  ): Promise<{
    product: ProductWithVariants | null;
    bundlePartners: ProductWithVariants[];
    relatedProducts: ProductWithVariants[];
    source: "supabase" | "demo";
  }> => {
    const cached = await getProductMetadataBySlug(slug);
    if (cached.source !== "supabase" || !cached.product) {
      return cached;
    }

    const combined = [cached.product, ...cached.bundlePartners, ...cached.relatedProducts];
    const reconciled = await reconcileExpiredHoldsOnProducts(combined);
    return {
      product: reconciled[0] ?? cached.product,
      bundlePartners: reconciled.slice(1, 1 + cached.bundlePartners.length),
      relatedProducts: reconciled.slice(1 + cached.bundlePartners.length),
      source: cached.source,
    };
  },
);
