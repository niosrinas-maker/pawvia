import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CatalogClient } from "@/components/product/CatalogClient";
import { Skeleton } from "@/components/ui/Skeleton";
import { urlSlugToCategory } from "@/lib/config";
import { buildBreadcrumbJsonLd, buildStoreMetadata, getSiteUrl, serializeJsonLd } from "@/lib/seo";
import { queryCatalogProducts, VALID_CATEGORIES, type CatalogSort } from "@/lib/supabase/catalog";
import { getCollectionBySlug, getCollectionCounts } from "@/lib/supabase/collections";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import type { PetType, ProductCategory, ProductSize } from "@/types/db";

interface CollectionPageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readSingle(sp: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const val = sp[key];
  return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
}

export async function generateMetadata({
  params,
  searchParams,
}: CollectionPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const sp = await searchParams;
  const isArabic = locale === "ar";
  const collection = await getCollectionBySlug(slug);

  if (!collection) {
    return buildStoreMetadata({
      locale,
      path: `/collections/${slug}`,
      title: isArabic ? "المجموعة غير موجودة" : "Collection Not Found",
      description: isArabic ? "تصفح جميع منتجات بافيا في الكويت." : "Browse Pawvia collections in Kuwait.",
      robots: { index: false, follow: true },
    });
  }

  const [counts, queryCheck] = await Promise.all([
    getCollectionCounts(),
    queryCatalogProducts({
      category: collection.filter.category,
      pet: collection.filter.pet_type,
      tag: collection.filter.tag,
      page: 1,
      limit: 1,
    }),
  ]);

  const title = isArabic ? collection.title_ar : collection.title_en;
  const hook = isArabic ? collection.hook_ar : collection.hook_en;
  const count = counts[collection.slug] ?? queryCheck.totalCount;
  const hasFilters = Object.keys(sp).some((k) => Boolean(sp[k]));
  const isEmpty = count === 0;

  return buildStoreMetadata({
    locale,
    path: `/collections/${slug}`,
    title,
    description:
      hook ||
      (isArabic
        ? `تسوّق ${title} من بافيا مع توصيل سريع في الكويت.`
        : `Shop ${title} from Pawvia with fast delivery across Kuwait.`),
    canonicalPath: `/${locale}/collections/${slug}`,
    robots: hasFilters || isEmpty ? { index: false, follow: true } : { index: true, follow: true },
    explicitImage: collection.image_url
      ? { url: collection.image_url, alt: title, width: 1200, height: 630 }
      : undefined,
  });
}

function CollectionGridSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[340px] w-full rounded-[24px]" />
        ))}
      </div>
    </div>
  );
}

export default async function CollectionLandingPage({
  params,
  searchParams,
}: CollectionPageProps) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const collection = await getCollectionBySlug(slug);
  if (!collection) {
    notFound();
  }

  const isArabic = locale === "ar";
  const tNav = await getTranslations({ locale, namespace: "nav" });
  const tHome = await getTranslations({ locale, namespace: "home" });

  const rawCategory = readSingle(sp, "category");
  const mappedCategory = urlSlugToCategory(rawCategory);
  const category =
    collection.filter.category ??
    mappedCategory ??
    (VALID_CATEGORIES.includes(rawCategory as ProductCategory)
      ? (rawCategory as ProductCategory)
      : undefined);

  const pet = collection.filter.pet_type ?? (readSingle(sp, "pet") as PetType | undefined);
  const tag = collection.filter.tag;
  const size = readSingle(sp, "size") as ProductSize | undefined;
  const color = readSingle(sp, "color");
  const maxPriceRaw = readSingle(sp, "maxPrice");
  const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : undefined;
  const onlyNew = readSingle(sp, "new") === "1";
  const onlyBestSeller = readSingle(sp, "bestseller") === "1";
  const onlySale = readSingle(sp, "sale") === "1";
  const q = readSingle(sp, "q");
  const sort = (readSingle(sp, "sort") as CatalogSort | undefined) ?? "featured";

  const [initialResult, counts, collectionCounts] = await Promise.all([
    queryCatalogProducts({
      category,
      pet,
      tag,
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
    getCollectionCounts(),
  ]);

  const title = isArabic ? collection.title_ar : collection.title_en;
  const hook = isArabic ? collection.hook_ar : collection.hook_en;
  const liveCount = collectionCounts[collection.slug] ?? initialResult.totalCount;

  const siteUrl = getSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: tNav("home"), url: `${siteUrl}/${locale}` },
    { name: tNav("shopAll"), url: `${siteUrl}/${locale}/shop` },
    { name: title, url: `${siteUrl}/${locale}/collections/${collection.slug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      {/* Collection Header Banner */}
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-chocolate-soft"
        >
          <Link href="/" className="hover:text-espresso">
            {tNav("home")}
          </Link>
          <ChevronRight
            className="h-3.5 w-3.5 text-chocolate-soft/70 rtl:rotate-180"
            aria-hidden="true"
          />
          <Link href="/shop" className="hover:text-espresso">
            {tNav("shopAll")}
          </Link>
          <ChevronRight
            className="h-3.5 w-3.5 text-chocolate-soft/70 rtl:rotate-180"
            aria-hidden="true"
          />
          <span className="font-semibold text-espresso">{title}</span>
        </nav>

        <div className="relative overflow-hidden rounded-[24px] border border-espresso/10 bg-gradient-to-br from-peach/70 via-cream to-rose/25 p-6 shadow-paw-soft sm:p-8">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="text-start lg:col-span-8">
              <span className="inline-flex rounded-full bg-white px-3 py-1 text-xs font-bold text-espresso shadow-sm">
                {tHome("bentoCount", { count: liveCount })}
              </span>
              <h1 className="mt-3 font-display text-3xl font-bold text-espresso sm:text-4xl">
                {title}
              </h1>
              {hook && (
                <p className="mt-2 max-w-[54ch] text-sm text-chocolate-soft sm:text-base">
                  {hook}
                </p>
              )}
            </div>

            {collection.image_url && (
              <div className="relative aspect-[16/9] overflow-hidden rounded-[18px] border border-espresso/10 bg-white lg:col-span-4">
                <Image
                  src={collection.image_url}
                  alt={title}
                  fill
                  preload
                  fetchPriority="high"
                  sizes="(max-width: 640px) 80vw, (max-width: 1024px) 90vw, 370px"
                  className="object-cover"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <Suspense fallback={<CollectionGridSkeleton />}>
        <CatalogClient
          locale={locale}
          title={title}
          subtitle={hook}
          initialResult={initialResult}
          counts={counts}
          lockedCategory={collection.filter.category}
          lockedPet={collection.filter.pet_type}
          lockedTag={collection.filter.tag}
          hideHeader={true}
          prioritizeFirstCards={false}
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
      </Suspense>
    </>
  );
}
