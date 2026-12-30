import { cache } from "react";
import { unstable_cache } from "next/cache";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { shouldShowDemoContent } from "@/lib/env";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { PetType, ProductCategory, ProductWithVariants } from "@/types/db";

export interface ActiveCatalogCounts {
  categories: Record<ProductCategory, number>;
  pets: Record<PetType, number>;
  totalActive: number;
}

function emptyCounts(): ActiveCatalogCounts {
  return {
    categories: {
      clothing: 0,
      collars_leashes: 0,
      toys: 0,
      bowls_feeders: 0,
      beds_grooming: 0,
      accessories: 0,
    },
    pets: {
      dog: 0,
      cat: 0,
      bird: 0,
      small_pet: 0,
    },
    totalActive: 0,
  };
}

export function computeCountsFromProducts(products: ProductWithVariants[]): ActiveCatalogCounts {
  const counts = emptyCounts();
  for (const product of products) {
    if (!product.is_active) continue;
    const variants = product.product_variants ?? [];
    if (variants.length > 0 && !variants.some((v) => v.stock_qty > 0)) continue;
    counts.totalActive += 1;
    counts.categories[product.category] = (counts.categories[product.category] ?? 0) + 1;
    for (const pet of product.pet_types) {
      counts.pets[pet] = (counts.pets[pet] ?? 0) + 1;
    }
  }
  return counts;
}

async function fetchUncachedCounts(showDemo: boolean): Promise<ActiveCatalogCounts> {
  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("id, category, pet_types, tags, images, is_active, product_variants(stock_qty)")
        .eq("is_active", true);

      if (!error && data && data.length > 0) {
        const visible = filterLaunchProducts(data as unknown as ProductWithVariants[], showDemo);
        return computeCountsFromProducts(visible);
      }
    } catch {
      // Fall back to demo counts
    }
  }

  return computeCountsFromProducts(filterLaunchProducts(DEMO_PRODUCTS, showDemo));
}

const getCachedCountsByDemoFlag = unstable_cache(
  async (showDemo: boolean) => fetchUncachedCounts(showDemo),
  ["active-catalog-counts"],
  { revalidate: 60, tags: ["catalog-counts"] },
);

/**
 * Cached active product counts per category and pet type, respecting NEXT_PUBLIC_SHOW_DEMO.
 */
export const getActiveCatalogCounts = cache(async (): Promise<ActiveCatalogCounts> => {
  const showDemo = shouldShowDemoContent();
  return getCachedCountsByDemoFlag(showDemo);
});
