import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  PET_SLUG_TO_TYPE,
  queryCatalogProducts,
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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; pet: string }>;
}): Promise<Metadata> {
  const { locale, pet } = await params;
  const petType = PET_SLUG_TO_TYPE[pet];
  const counts = await getActiveCatalogCounts();
  const isEmpty = !petType || (counts.pets[petType] ?? 0) === 0;
  return {
    title: pet.replace(/-/g, " "),
    ...(isEmpty ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical: `/${locale}/pets/${pet}`,
      languages: {
        en: `/en/pets/${pet}`,
        ar: `/ar/pets/${pet}`,
      },
    },
  };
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

  const category = readSingle(sp, "category") as ProductCategory | undefined;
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

  return (
    <CatalogClient
      locale={locale}
      title={tNav(`pets.${petType}`)}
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
  );
}
