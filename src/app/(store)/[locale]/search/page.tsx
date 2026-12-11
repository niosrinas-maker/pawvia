import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { queryCatalogProducts, type CatalogSort } from "@/lib/supabase/catalog";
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
  return {
    title: locale === "ar" ? "بحث المنتجات" : "Search",
    robots: { index: false, follow: true },
    alternates: {
      canonical: `/${locale}/search`,
      languages: { en: "/en/search", ar: "/ar/search" },
    },
  };
}

export default async function SearchPage({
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

  const q = readSingle(sp, "q");
  const category = readSingle(sp, "category") as ProductCategory | undefined;
  const pet = readSingle(sp, "pet") as PetType | undefined;
  const size = readSingle(sp, "size") as ProductSize | undefined;
  const sort = (readSingle(sp, "sort") as CatalogSort | undefined) ?? "featured";

  const [initialResult, counts] = await Promise.all([
    queryCatalogProducts({
      q,
      category,
      pet,
      size,
      sort,
      page: 1,
      limit: 8,
    }),
    getActiveCatalogCounts(),
  ]);

  return (
    <CatalogClient
      locale={locale}
      title={t("searchTitle")}
      subtitle={t("searchSubtitle")}
      initialResult={initialResult}
      counts={counts}
      initialParams={{ q, category, pet, size, sort }}
      focusSearch
    />
  );
}
