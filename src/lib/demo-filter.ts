import { shouldShowDemoContent } from "@/lib/env";
import type { ImageEntry, ProductWithVariants } from "@/types/db";

const DEMO_PREFIX_EN = /^demo item\s*[—–-]\s*/i;
const DEMO_PREFIX_AR = /^منتج تجريبي\s*[—–-]\s*/i;

export function hasRealMainImage(main: ImageEntry | undefined | null): boolean {
  if (!main) return false;
  const url = typeof main === "string" ? main : main.url;
  return Boolean(url && !url.startsWith("placeholder://"));
}

export function stripDemoPrefix(text: string): string {
  return text.replace(DEMO_PREFIX_EN, "").replace(DEMO_PREFIX_AR, "").trim();
}

export function sanitizeProductForDisplay(
  product: ProductWithVariants,
  showDemo = shouldShowDemoContent(),
): ProductWithVariants {
  if (showDemo) return product;
  return {
    ...product,
    description_en: stripDemoPrefix(product.description_en),
    description_ar: stripDemoPrefix(product.description_ar),
  };
}

/**
 * Filters and cleans catalog/product lists according to NEXT_PUBLIC_SHOW_DEMO.
 * When NEXT_PUBLIC_SHOW_DEMO is false (default):
 * - Excludes demo-tagged products that lack a real main photo
 * - Strips leading "Demo item —" / "منتج تجريبي —" markers from descriptions
 */
export function filterLaunchProducts(
  products: ProductWithVariants[],
  showDemo = shouldShowDemoContent(),
): ProductWithVariants[] {
  return products
    .filter((p) => {
      if (!p.is_active) return false;
      if (!showDemo && p.tags.includes("demo") && !hasRealMainImage(p.images?.main)) {
        return false;
      }
      return true;
    })
    .map((p) => sanitizeProductForDisplay(p, showDemo));
}
