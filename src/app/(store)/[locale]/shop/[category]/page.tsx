import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { categoryToUrlSlug, urlSlugToCategory } from "@/lib/config";
import {
  buildBreadcrumbJsonLd,
  buildStoreMetadata,
  getSiteUrl,
  serializeJsonLd,
} from "@/lib/seo";
import { queryCatalogProducts, type CatalogSort } from "@/lib/supabase/catalog";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import type { PetType, ProductSize } from "@/types/db";
import { CatalogClient } from "@/components/product/CatalogClient";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function readSingle(sp: SearchParamsRecord, key: string): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

const CATEGORY_FILTER_KEYS = [
  "pet",
  "size",
  "color",
  "maxPrice",
  "new",
  "bestseller",
  "sale",
  "q",
  "sort",
] as const;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  const { locale, category } = await params;
  const sp = await searchParams;
  const typedCategory = urlSlugToCategory(category);
  if (!typedCategory) {
    return buildStoreMetadata({
      locale,
      path: "/shop",
      title: locale === "ar" ? "الفئة غير موجودة" : "Category Not Found",
      description:
        locale === "ar"
          ? "لم يتم العثور على هذه الفئة في متجر بافيا."
          : "This product category could not be found at Pawvia Kuwait.",
      robots: { index: false, follow: true },
    });
  }

  const [tNav, counts] = await Promise.all([
    getTranslations({ locale, namespace: "nav" }),
    getActiveCatalogCounts(),
  ]);

  const categorySlug = categoryToUrlSlug(typedCategory);
  const categoryTitle = tNav(`categories.${typedCategory}`);
  const categoryDesc = tNav(`categoryDesc.${typedCategory}`);
  const isEmpty = (counts.categories[typedCategory] ?? 0) === 0;
  const hasFilters = CATEGORY_FILTER_KEYS.some((key) => Boolean(readSingle(sp, key)));

  return buildStoreMetadata({
    locale,
    path: `/shop/${categorySlug}`,
    title: categoryTitle,
    description: categoryDesc,
    canonicalPath: `/${locale}/shop/${categorySlug}`,
    usesColocatedOgImage: true,
    ...(isEmpty || hasFilters ? { robots: { index: false, follow: true } } : {}),
  });
}

export default async function ShopCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { locale, category } = await params;
  const typedCategory = urlSlugToCategory(category);
  if (!typedCategory) {
    notFound();
  }

  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("catalog");
  const tNav = await getTranslations("nav");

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

  const categorySlug = categoryToUrlSlug(typedCategory);
  const categoryTitle = tNav(`categories.${typedCategory}`);
  const siteUrl = getSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: tNav("home"), url: `${siteUrl}/${locale}` },
    { name: tNav("shopAll"), url: `${siteUrl}/${locale}/shop` },
    { name: categoryTitle, url: `${siteUrl}/${locale}/shop/${categorySlug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <CatalogClient
        locale={locale}
        title={categoryTitle}
        subtitle={tNav(`categoryDesc.${typedCategory}`) || t("shopSubtitle")}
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
    </>
  );
}
