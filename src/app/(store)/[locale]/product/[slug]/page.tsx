import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { resolveImageUrl } from "@/lib/images";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildProductJsonLd, buildStoreMetadata, serializeJsonLd } from "@/lib/seo";
import { getProductBySlug, getProductMetadataBySlug } from "@/lib/supabase/catalog";
import { getProductRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient, createSessionServerClient } from "@/lib/supabase/server";
import { getBreeds, getStoreSettings } from "@/lib/supabase/settings";
import type { ImageEntry, PetProfileRow, PetType, ProductSize, ReviewRow } from "@/types/db";
import { isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";

const getCachedApprovedReviews = unstable_cache(
  async (productId: string): Promise<ReviewRow[]> => {
    const publicSb = createPublicServerClient();
    if (!publicSb) return [];
    const { data } = await publicSb
      .from("reviews")
      .select("*")
      .eq("product_id", productId)
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    return (data ?? []) as unknown as ReviewRow[];
  },
  ["approved-product-reviews"],
  { revalidate: 30, tags: ["catalog-counts"] },
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const { product } = await getProductMetadataBySlug(slug);
  if (!product) {
    return buildStoreMetadata({
      locale,
      path: `/product/${slug}`,
      title: locale === "ar" ? "المنتج غير موجود" : "Product Not Found",
      description:
        locale === "ar"
          ? "لم يتم العثور على هذا المنتج في متجر بافيا الكويت."
          : "This product could not be found at Pawvia Kuwait.",
      robots: { index: false, follow: true },
    });
  }

  const isArabic = locale === "ar";
  const title = isArabic ? product.name_ar : product.name_en;
  const description = isArabic ? product.description_ar : product.description_en;

  return buildStoreMetadata({
    locale,
    path: `/product/${slug}`,
    title,
    description,
    usesColocatedOgImage: true,
  });
}

function collectProductImageUrls(entries: Array<ImageEntry | undefined>): string[] {
  const urls: string[] = [];
  for (const entry of entries) {
    if (!entry || isPlaceholderImageEntry(entry)) continue;
    const url = resolveImageUrl(entry);
    if (url && !urls.includes(url)) {
      urls.push(url);
    }
  }
  return urls.length > 0 ? urls : ["/brand/pawvia-logo.jpg"];
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const colorParam = typeof sp.color === "string" ? sp.color : Array.isArray(sp.color) ? sp.color[0] : undefined;
  const sizeParam = typeof sp.size === "string" ? sp.size : Array.isArray(sp.size) ? sp.size[0] : undefined;

  const [meta, tNav, storeSettings, breeds] = await Promise.all([
    getProductMetadataBySlug(slug),
    getTranslations({ locale, namespace: "nav" }),
    getStoreSettings(),
    getBreeds(),
  ]);

  if (!meta.product) {
    notFound();
  }

  const baseProduct = meta.product;

  // Run live effective stock RPC, cached approved reviews, optional rating fallback,
  // and signed-in personalization concurrently instead of sequentially.
  const loadSignedInContext = async (): Promise<{
    isSignedIn: boolean;
    rewardBalancePoints: number;
    pets: Array<Pick<PetProfileRow, "name" | "species" | "recommended_size">>;
  }> => {
    const cookieStore = await cookies();
    const hasAuthCookie = cookieStore.getAll().some((c) => c.name.startsWith("sb-"));
    if (!hasAuthCookie) {
      return { isSignedIn: false, rewardBalancePoints: 0, pets: [] };
    }

    const sessionSb = await createSessionServerClient();
    if (!sessionSb) {
      return { isSignedIn: false, rewardBalancePoints: 0, pets: [] };
    }

    const {
      data: { user },
    } = await sessionSb.auth.getUser();
    if (!user) {
      return { isSignedIn: false, rewardBalancePoints: 0, pets: [] };
    }

    const fetchBalance = async (): Promise<number> => {
      if (!storeSettings.rewards.enabled) return 0;
      try {
        const { data: balData } = await sessionSb
          .from("my_reward_balance")
          .select("balance_points")
          .eq("user_id", user.id)
          .maybeSingle();
        return balData && typeof balData.balance_points === "number"
          ? balData.balance_points
          : 0;
      } catch {
        return 0;
      }
    };

    const fetchPets = async (): Promise<
      Array<Pick<PetProfileRow, "name" | "species" | "recommended_size">>
    > => {
      if (baseProduct.category !== "clothing") return [];
      const { data: petsData } = await sessionSb
        .from("pet_profiles")
        .select("name, species, recommended_size")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      return (petsData ?? []) as unknown as Array<
        Pick<PetProfileRow, "name" | "species" | "recommended_size">
      >;
    };

    const [rewardBalancePoints, pets] = await Promise.all([
      fetchBalance(),
      fetchPets(),
    ]);
    return { isSignedIn: true, rewardBalancePoints, pets };
  };

  // Avoid redundant product_rating_summary round-trip when attachRatingSummaries already
  // checked Supabase and returned null (meaning zero approved reviews).
  const loadRatingMap = () => {
    if (meta.source !== "supabase") {
      return Promise.resolve<Record<string, { product_id: string; avg_rating: number; review_count: number }>>(
        baseProduct.rating_summary ? { [baseProduct.id]: baseProduct.rating_summary } : {},
      );
    }
    if (baseProduct.rating_summary !== undefined) {
      return Promise.resolve<Record<string, { product_id: string; avg_rating: number; review_count: number }>>(
        baseProduct.rating_summary ? { [baseProduct.id]: baseProduct.rating_summary } : {},
      );
    }
    return getProductRatingSummaries([baseProduct.id]);
  };

  const [{ product, bundlePartners, relatedProducts }, reviews, ratingMap, userCtx] =
    await Promise.all([
      getProductBySlug(slug),
      getCachedApprovedReviews(baseProduct.id),
      loadRatingMap(),
      loadSignedInContext(),
    ]);

  if (!product) {
    notFound();
  }

  const { isSignedIn, rewardBalancePoints, pets } = userCtx;
  const matchedPetRow = pets.find(
    (pet) =>
      pet.recommended_size &&
      product.pet_types.includes(pet.species) &&
      (product.product_variants ?? []).some(
        (v) => v.size === pet.recommended_size && v.stock_qty > 0,
      ),
  );
  const matchedPet: { name: string; recommendedSize: ProductSize; species: PetType } | null =
    matchedPetRow && matchedPetRow.recommended_size
      ? {
          name: matchedPetRow.name,
          recommendedSize: matchedPetRow.recommended_size,
          species: matchedPetRow.species,
        }
      : null;
  const ratingSummary =
    product.rating_summary ??
    ratingMap[product.id] ??
    (reviews.length > 0
      ? {
          product_id: product.id,
          avg_rating: Number(
            (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1),
          ),
          review_count: reviews.length,
        }
      : null);

  const productImages = collectProductImageUrls([
    product.images.main,
    product.images.front,
    product.images.side,
    product.images.back,
    ...(product.images.lifestyle ?? []),
  ]);

  const { productJsonLd, breadcrumbJsonLd } = buildProductJsonLd({
    product,
    locale,
    categoryLabel: tNav(`categories.${product.category}`),
    images: productImages,
    reviews,
    ratingSummary,
    storeSettings,
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <ProductDetailClient
        product={product}
        bundlePartners={bundlePartners}
        relatedProducts={relatedProducts}
        reviews={reviews}
        ratingSummary={ratingSummary}
        matchedPet={matchedPet}
        isSignedIn={isSignedIn}
        livePaymentsEnabled={isLivePaymentConfigured()}
        storeSettings={storeSettings}
        breeds={breeds}
        rewardBalancePoints={rewardBalancePoints}
        initialColorParam={colorParam}
        initialSizeParam={sizeParam}
        locale={locale}
      />
    </>
  );
}
