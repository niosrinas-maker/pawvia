import { createPublicServerClient } from "@/lib/supabase/server";
import type { ProductRatingSummary, ProductWithVariants } from "@/types/db";

/**
 * Reads approved rating aggregates strictly from public.product_rating_summary.
 * Products with zero approved reviews are absent (never returns fabricated averages).
 */
export async function getProductRatingSummaries(
  productIds: string[],
): Promise<Record<string, ProductRatingSummary>> {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const supabase = createPublicServerClient();
  if (!supabase) return {};

  try {
    const { data, error } = await supabase
      .from("product_rating_summary")
      .select("product_id, avg_rating, review_count")
      .in("product_id", uniqueIds);

    if (error || !data) {
      return {};
    }

    const map: Record<string, ProductRatingSummary> = {};
    for (const row of data as ProductRatingSummary[]) {
      if (row.review_count >= 1) {
        map[row.product_id] = {
          product_id: row.product_id,
          avg_rating: Number(row.avg_rating),
          review_count: Number(row.review_count),
        };
      }
    }
    return map;
  } catch {
    return {};
  }
}

export async function attachRatingSummaries(
  products: ProductWithVariants[],
): Promise<ProductWithVariants[]> {
  if (products.length === 0) return products;
  const summaries = await getProductRatingSummaries(products.map((p) => p.id));
  return products.map((product) => ({
    ...product,
    rating_summary: summaries[product.id] ?? null,
  }));
}
