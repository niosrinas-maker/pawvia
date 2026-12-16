import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { urlSlugToCategory } from "@/lib/config";
import { buildStoreMetadata } from "@/lib/seo";
import {
  queryCatalogProducts,
  VALID_CATEGORIES,
  type CatalogSort,
} from "@/lib/supabase/catalog";
import { getActiveCollections, getCollectionCounts } from "@/lib/supabase/collections";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { getBreeds, getStoreSettings } from "@/lib/supabase/settings";
import type { PetType, ProductCategory, ProductSize } from "@/types/db";
import { CategoryBento } from "@/components/home/CategoryBento";
import { CatalogClient } from "@/components/product/CatalogClient";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function readSingle(sp: SearchParamsRecord, key: string): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

const SHOP_FILTER_KEYS = [
  "category",
  "pet",
  "size",
  "color",
  "maxPrice",
  "new",
  "bestseller",
  "sale",
  "q",
  "fits",
  "sort",
] as const;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const [tMeta, counts] = await Promise.all([
    getTranslations({ locale, namespace: "meta" }),
    getActiveCatalogCounts(),
  ]);

  const hasFilters = SHOP_FILTER_KEYS.some((key) => Boolean(readSingle(sp, key)));
  const shouldNoindex = counts.totalActive === 0 || hasFilters;

  return buildStoreMetadata({
    locale,
    path: "/shop",
    title: tMeta("shopTitle"),
    description: tMeta("shopDescription"),
    canonicalPath: `/${locale}/shop`,
    ...(shouldNoindex ? { robots: { index: false, follow: true } } : {}),
  });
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
  const mappedCategory = urlSlugToCategory(rawCategory);
  const category =
    mappedCategory ??
    (VALID_CATEGORIES.includes(rawCategory as ProductCategory)
      ? (rawCategory as ProductCategory)
      : undefined);
  const pet = readSingle(sp, "pet") as PetType | undefined;
  const size = readSingle(sp, "size") as ProductSize | undefined;
  const color = readSingle(sp, "color");
  const maxPriceRaw = readSingle(sp, "maxPrice");
  const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : undefined;
  const onlyNew = readSingle(sp, "new") === "1";
  const onlyBestSeller = readSingle(sp, "bestseller") === "1";
  const onlySale = readSingle(sp, "sale") === "1";
  const q = readSingle(sp, "q");
  const fits = readSingle(sp, "fits");
  const sort = (readSingle(sp, "sort") as CatalogSort | undefined) ?? "featured";

  const [initialResult, counts, collections, collectionCounts, breeds, settings] =
    await Promise.all([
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
        fits,
        sort,
        page: 1,
        limit: 8,
      }),
      getActiveCatalogCounts(),
      getActiveCollections(),
      getCollectionCounts(),
      getBreeds(),
      getStoreSettings(),
    ]);

  return (
    <>
      <CategoryBento
        collections={collections}
        counts={collectionCounts}
        locale={locale}
        variant="compact"
      />
      <CatalogClient
        locale={locale}
        title={t("shopTitle")}
        subtitle={t("shopSubtitle")}
        initialResult={initialResult}
        counts={counts}
        breeds={breeds}
        bedClearanceCm={settings.sizing.bed_clearance_cm}
        showSizeFinderStrip={true}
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
          fits,
          sort,
        }}
      />
    </>
  );
}
