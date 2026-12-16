import { NextRequest, NextResponse } from "next/server";
import { urlSlugToCategory } from "@/lib/config";
import { queryCatalogProducts, VALID_CATEGORIES, type CatalogSort } from "@/lib/supabase/catalog";
import type { PetType, ProductCategory, ProductSize } from "@/types/db";

const VALID_PETS: PetType[] = ["dog", "cat", "bird", "small_pet"];
const VALID_SIZES: ProductSize[] = ["XS", "S", "M", "L", "XL"];
const VALID_SORTS: CatalogSort[] = [
  "featured",
  "newest",
  "price_asc",
  "price_desc",
  "best_sellers",
];

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;

  const rawCategory = sp.get("category") ?? undefined;
  const category =
    urlSlugToCategory(rawCategory) ??
    (VALID_CATEGORIES.includes(rawCategory as ProductCategory)
      ? (rawCategory as ProductCategory)
      : undefined);

  const rawPet = sp.get("pet") ?? undefined;
  const pet = VALID_PETS.includes(rawPet as PetType) ? (rawPet as PetType) : undefined;

  const rawSize = sp.get("size") ?? undefined;
  const size = VALID_SIZES.includes(rawSize as ProductSize) ? (rawSize as ProductSize) : undefined;

  const rawSort = sp.get("sort") ?? undefined;
  const sort = VALID_SORTS.includes(rawSort as CatalogSort)
    ? (rawSort as CatalogSort)
    : "featured";

  const minPriceRaw = sp.get("minPrice");
  const maxPriceRaw = sp.get("maxPrice");
  const minPrice = minPriceRaw !== null && minPriceRaw !== "" ? Number(minPriceRaw) : undefined;
  const maxPrice = maxPriceRaw !== null && maxPriceRaw !== "" ? Number(maxPriceRaw) : undefined;

  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const limit = Math.max(1, Math.min(24, Number(sp.get("limit") ?? "8") || 8));

  const tag = sp.get("tag")?.trim() || undefined;
  const fits = sp.get("fits")?.trim() || undefined;

  const result = await queryCatalogProducts({
    category,
    pet,
    tag,
    fits,
    size,
    color: sp.get("color") || undefined,
    minPrice: Number.isFinite(minPrice) ? minPrice : undefined,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
    onlyNew: sp.get("new") === "1",
    onlyBestSeller: sp.get("bestseller") === "1",
    onlySale: sp.get("sale") === "1",
    q: sp.get("q") || undefined,
    sort,
    page,
    limit,
  });

  return NextResponse.json(result);
}
