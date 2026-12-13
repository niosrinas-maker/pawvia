import { createPublicServerClient } from "@/lib/supabase/server";
import type { ProductWithVariants } from "@/types/db";

export interface StockHoldSlice {
  quantity: number;
  status: string;
  payment_status: string;
  expires_at: string | null;
}

/**
 * Pure helper computing effective purchasable stock by ignoring expired awaiting_payment holds.
 * Used both in SQL (`get_effective_variant_stock`) and unit tests.
 */
export function computeEffectiveVariantStock(
  persistedStockQty: number,
  holds: StockHoldSlice[],
  nowMs = Date.now(),
): number {
  let expiredHeldQty = 0;
  for (const hold of holds) {
    if (
      hold.status === "awaiting_payment" &&
      hold.payment_status === "pending" &&
      hold.expires_at
    ) {
      const expiresMs = new Date(hold.expires_at).getTime();
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
        expiredHeldQty += Math.max(0, Math.floor(hold.quantity));
      }
    }
  }
  return Math.max(0, Math.floor(persistedStockQty) + expiredHeldQty);
}

/**
 * Queries the read-only `get_effective_variant_stock` SQL RPC which adds back
 * expired `awaiting_payment` holds without exposing order or PII rows.
 */
export async function fetchEffectiveVariantStockMap(
  variantIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const uniqueIds = Array.from(new Set(variantIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  const supabase = createPublicServerClient();
  if (!supabase) return result;

  try {
    const { data, error } = await supabase.rpc("get_effective_variant_stock", {
      p_variant_ids: uniqueIds,
    });

    if (error || !Array.isArray(data)) {
      return result;
    }

    for (const row of data) {
      if (
        row &&
        typeof row.variant_id === "string" &&
        typeof row.available_qty === "number"
      ) {
        result.set(row.variant_id, Math.max(0, row.available_qty));
      }
    }
  } catch {
    // Graceful no-op before migration 0011 is applied or offline
  }

  return result;
}

/**
 * Overlays live effective variant stock (ignoring expired holds) onto product records.
 * Safe to invoke outside `unstable_cache` so PDP/catalog never display stale 0-stock holds.
 */
export async function reconcileExpiredHoldsOnProducts<T extends ProductWithVariants>(
  products: T[],
): Promise<T[]> {
  if (products.length === 0) return products;

  const variantIds: string[] = [];
  for (const product of products) {
    for (const variant of product.product_variants ?? []) {
      if (variant.id) {
        variantIds.push(variant.id);
      }
    }
  }

  if (variantIds.length === 0) return products;

  const stockMap = await fetchEffectiveVariantStockMap(variantIds);
  if (stockMap.size === 0) return products;

  return products.map((product) => ({
    ...product,
    product_variants: (product.product_variants ?? []).map((variant) => {
      const liveQty = stockMap.get(variant.id);
      if (typeof liveQty !== "number") return variant;
      return {
        ...variant,
        stock_qty: liveQty,
      };
    }),
  }));
}
