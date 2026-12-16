import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { ProductMediaRow, ProductWithVariants } from "@/types/db";

const DEMO_BY_SLUG = new Map(DEMO_PRODUCTS.map((p) => [p.slug, p]));

function applyPre0012Fallback(product: ProductWithVariants): ProductWithVariants {
  if (product.key_spec_en !== undefined) return product;
  const demo = DEMO_BY_SLUG.get(product.slug);
  if (!demo) return product;
  return {
    ...product,
    key_spec_en: demo.key_spec_en ?? null,
    key_spec_ar: demo.key_spec_ar ?? null,
    bundle_spotlight: product.bundle_spotlight ?? demo.bundle_spotlight ?? false,
  };
}

/**
 * Fetches additional `product_media` rows (macro/detail/lifestyle/spin frames)
 * and attaches them cleanly to products. Fails gracefully if migration 0012
 * has not been run yet.
 */
export async function attachProductMedia(
  products: ProductWithVariants[],
): Promise<ProductWithVariants[]> {
  if (products.length === 0) return products;

  const supabase = createPublicServerClient();
  if (!supabase) return products.map(applyPre0012Fallback);

  try {
    const productIds = Array.from(new Set(products.map((p) => p.id)));
    const { data, error } = await supabase
      .from("product_media")
      .select("*")
      .in("product_id", productIds)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return products.map(applyPre0012Fallback);
    }

    const byProduct = new Map<string, ProductMediaRow[]>();
    for (const row of data as unknown as ProductMediaRow[]) {
      const existing = byProduct.get(row.product_id);
      if (existing) {
        existing.push(row);
      } else {
        byProduct.set(row.product_id, [row]);
      }
    }

    return products.map((p) => ({
      ...applyPre0012Fallback(p),
      product_media: byProduct.get(p.id) ?? p.product_media ?? [],
    }));
  } catch {
    return products.map(applyPre0012Fallback);
  }
}
