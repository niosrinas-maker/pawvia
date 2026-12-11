import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  queryCatalogProducts,
  VALID_CATEGORIES,
  type CatalogSort,
} from "@/lib/supabase/catalog";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import type { PetType, ProductCategory, ProductSize } from "@/types/db";
import { CatalogClient } from "@/components/product/CatalogClient";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function readSingle(sp: SearchParamsRecord, key: string): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const counts = await getActiveCatalogCounts();
  return {
    title: locale === "ar" ? "تسوق الكل" : "Shop All",
    ...(counts.totalActive === 0 ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical: `/${locale}/shop`,
      languages: { en: "/en/shop", ar: "/ar/shop" },
    },
  };
}

export default async function ShopPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("catalog");

  const rawCategory = readSingle(sp, "category");
  const category = VALID_CATEGORIES.includes(rawCategory as ProductCategory)
    ? (rawCategory as ProductCategory)
    : undefined;
  const pet = readSingle(sp, "pet") as PetType | undefined;
  const size = readSingle(sp, "size") as ProductSize | undefined;
  const color = readSingle(sp, "color");
  const maxPriceRaw = readSingle(sp, "maxPrice");
  const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : undefined;
  const onlyNew = readSingle(sp, "new") === "1";
  const onlyBestSeller = readSingle(sp, "bestseller") === "1";
  const onlySale = readSingle(sp, "sale") === "1";
  const q = readSingle(sp, "q");
  const sort = (readSingle(sp, "sort") as CatalogSort | undefined) ?? "featured";

  const [initialResult, counts] = await Promise.all([
    queryCatalogProducts({
      category,
      pet,
      size,
      color,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
      onlyNew,
      onlyBestSeller,
      onlySale,
      q,
      sort,
      page: 1,
      limit: 8,
    }),
    getActiveCatalogCounts(),
  ]);

  return (
    <CatalogClient
      locale={locale}
      title={t("shopTitle")}
      subtitle={t("shopSubtitle")}
      initialResult={initialResult}
      counts={counts}
      initialParams={{
        category,
        pet,
        size,
        color,
        maxPrice,
        onlyNew,
        onlyBestSeller,
        onlySale,
        q,
        sort,
      }}
    />
  );
}
