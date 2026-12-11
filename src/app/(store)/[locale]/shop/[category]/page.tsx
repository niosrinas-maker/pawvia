import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { queryCatalogProducts, VALID_CATEGORIES, type CatalogSort } from "@/lib/supabase/catalog";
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
  params: Promise<{ locale: string; category: string }>;
}): Promise<Metadata> {
  const { locale, category } = await params;
  const counts = await getActiveCatalogCounts();
  const isEmpty = (counts.categories[category as ProductCategory] ?? 0) === 0;
  return {
    title: category.replace(/_/g, " "),
    ...(isEmpty ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical: `/${locale}/shop/${category}`,
      languages: {
        en: `/en/shop/${category}`,
        ar: `/ar/shop/${category}`,
      },
    },
  };
}

export default async function ShopCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { locale, category } = await params;
  if (!VALID_CATEGORIES.includes(category as ProductCategory)) {
    notFound();
  }

  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("catalog");
  const tNav = await getTranslations("nav");

  const typedCategory = category as ProductCategory;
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
      category: typedCategory,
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
      title={tNav(`categories.${typedCategory}`)}
      subtitle={t("shopSubtitle")}
      initialResult={initialResult}
      counts={counts}
      initialParams={{
        category: typedCategory,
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
      lockedCategory={typedCategory}
    />
  );
}
