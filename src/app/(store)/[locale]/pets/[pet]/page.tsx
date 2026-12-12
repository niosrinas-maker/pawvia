import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { urlSlugToCategory } from "@/lib/config";
import {
  buildBreadcrumbJsonLd,
  buildStoreMetadata,
  getSiteUrl,
  serializeJsonLd,
} from "@/lib/seo";
import {
  PET_SLUG_TO_TYPE,
  queryCatalogProducts,
  VALID_CATEGORIES,
  type CatalogSort,
} from "@/lib/supabase/catalog";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import type { ProductCategory, ProductSize } from "@/types/db";
import { CatalogClient } from "@/components/product/CatalogClient";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function readSingle(sp: SearchParamsRecord, key: string): string | undefined {
  const val = sp[key];
  return Array.isArray(val) ? val[0] : val;
}

const PET_FILTER_KEYS = [
  "category",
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
  params: Promise<{ locale: string; pet: string }>;
  searchParams: Promise<SearchParamsRecord>;
}): Promise<Metadata> {
  const { locale, pet } = await params;
  const sp = await searchParams;
  const petType = PET_SLUG_TO_TYPE[pet];
  const isArabic = locale === "ar";

  if (!petType) {
    return buildStoreMetadata({
      locale,
      path: "/shop",
      title: isArabic ? "القسم غير موجود" : "Collection Not Found",
      description: isArabic
        ? "لم يتم العثور على قسم الحيوانات الأليفة المطلوب."
        : "This pet collection could not be found at Pawvia Kuwait.",
      robots: { index: false, follow: true },
    });
  }

  const [tNav, counts] = await Promise.all([
    getTranslations({ locale, namespace: "nav" }),
    getActiveCatalogCounts(),
  ]);

  const petLabel = tNav(`pets.${petType}`);
  const petDesc = tNav(`petsDesc.${petType}`);
  const description = isArabic
    ? `${petLabel} — ${petDesc}. توصيل سريع في جميع محافظات الكويت.`
    : `${petLabel}: ${petDesc}. Fast delivery across Kuwait.`;
  const isEmpty = (counts.pets[petType] ?? 0) === 0;
  const hasFilters = PET_FILTER_KEYS.some((key) => Boolean(readSingle(sp, key)));

  return buildStoreMetadata({
    locale,
    path: `/pets/${pet}`,
    title: isArabic ? `مستلزمات ${petLabel}` : `Shop for ${petLabel}`,
    description,
    canonicalPath: `/${locale}/pets/${pet}`,
    usesColocatedOgImage: true,
    ...(isEmpty || hasFilters ? { robots: { index: false, follow: true } } : {}),
  });
}

export default async function PetCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; pet: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { locale, pet } = await params;
  const petType = PET_SLUG_TO_TYPE[pet];
  if (!petType) {
    notFound();
  }

  const sp = await searchParams;
  setRequestLocale(locale);
  const tNav = await getTranslations("nav");

  const rawCategory = readSingle(sp, "category");
  const mappedCategory = urlSlugToCategory(rawCategory);
  const category =
    mappedCategory ??
    (VALID_CATEGORIES.includes(rawCategory as ProductCategory)
      ? (rawCategory as ProductCategory)
      : undefined);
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
      pet: petType,
      category,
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

  const petLabel = tNav(`pets.${petType}`);
  const siteUrl = getSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: tNav("home"), url: `${siteUrl}/${locale}` },
    { name: tNav("shopAll"), url: `${siteUrl}/${locale}/shop` },
    { name: petLabel, url: `${siteUrl}/${locale}/pets/${pet}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <CatalogClient
        locale={locale}
        title={petLabel}
        subtitle={tNav(`petsDesc.${petType}`)}
        initialResult={initialResult}
        counts={counts}
        initialParams={{
          pet: petType,
          category,
          size,
          color,
          maxPrice,
          onlyNew,
          onlyBestSeller,
          onlySale,
          q,
          sort,
        }}
        lockedPet={petType}
      />
    </>
  );
}
