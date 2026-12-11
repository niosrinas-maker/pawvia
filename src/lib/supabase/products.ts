import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { attachRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient } from "@/lib/supabase/server";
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
    const enriched = await attachRatingSummaries(filtered);
    return {
      products: enriched,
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
