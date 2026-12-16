import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { attachProductMedia } from "@/lib/supabase/media";
import { attachRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient } from "@/lib/supabase/server";
import { reconcileExpiredHoldsOnProducts } from "@/lib/supabase/stock";
import type { ProductWithVariants } from "@/types/db";

export interface FeaturedProductsResult {
  products: ProductWithVariants[];
  source: "supabase" | "demo";
  warning: string | null;
}

export async function getFeaturedProducts(limit = 4): Promise<FeaturedProductsResult> {
  const demoFallback = filterLaunchProducts(DEMO_PRODUCTS).slice(0, limit);
  const supabase = createPublicServerClient();
  if (!supabase) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[Pawvia] Supabase env missing; serving demo products for featured showcase.");
    }
    return {
      products: demoFallback,
      source: "demo",
      warning: "Supabase environment variables missing; showing demo products.",
    };
  }

  try {
    const { data, error } = await supabase
      .from("products")
      .select("*, product_variants(*)")
      .eq("is_active", true)
      .eq("is_featured", true)
      .order("created_at", { ascending: false })
      .limit(limit * 3);

    if (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn(
          `[Pawvia] Supabase featured products query failed (${error.message}); falling back to demo data.`,
        );
      }
      return {
        products: demoFallback,
        source: "demo",
        warning: error.message,
      };
    }

    if (!data || data.length === 0) {
      if (process.env.NODE_ENV === "development") {
        console.warn("[Pawvia] Supabase products table returned 0 featured items; using demo data.");
      }
      return {
        products: demoFallback,
        source: "demo",
        warning: "No featured products in database yet; showing demo products.",
      };
    }

    const filtered = filterLaunchProducts(data as unknown as ProductWithVariants[]).slice(0, limit);
    const [enriched, withMedia, stockAware] = await Promise.all([
      attachRatingSummaries(filtered),
      attachProductMedia(filtered),
      reconcileExpiredHoldsOnProducts(filtered),
    ]);
    const mediaById = new Map(withMedia.map((p) => [p.id, p]));
    const reconciledById = new Map(stockAware.map((p) => [p.id, p.product_variants]));
    return {
      products: enriched.map((p) => {
        const enrichedMedia = mediaById.get(p.id);
        return {
          ...p,
          key_spec_en: enrichedMedia?.key_spec_en ?? p.key_spec_en,
          key_spec_ar: enrichedMedia?.key_spec_ar ?? p.key_spec_ar,
          bundle_spotlight: enrichedMedia?.bundle_spotlight ?? p.bundle_spotlight,
          product_media: enrichedMedia?.product_media ?? [],
          product_variants: reconciledById.get(p.id) ?? p.product_variants,
        };
      }),
      source: "supabase",
      warning: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown Supabase error";
    if (process.env.NODE_ENV === "development") {
      console.warn(`[Pawvia] Supabase error (${message}); falling back to demo data.`);
    }
    return {
      products: demoFallback,
      source: "demo",
      warning: message,
    };
  }
}
