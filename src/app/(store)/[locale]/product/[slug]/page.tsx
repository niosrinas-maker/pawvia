import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { resolveImageUrl } from "@/lib/images";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildProductJsonLd, buildStoreMetadata, serializeJsonLd } from "@/lib/seo";
import { getProductBySlug } from "@/lib/supabase/catalog";
import { getProductRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient, createSessionServerClient } from "@/lib/supabase/server";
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
  const { product } = await getProductBySlug(slug);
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
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const [{ product, bundlePartners, relatedProducts }, tNav] = await Promise.all([
    getProductBySlug(slug),
    getTranslations({ locale, namespace: "nav" }),
  ]);

  if (!product) {
    notFound();
  }

  const reviews = await getCachedApprovedReviews(product.id);
  let isSignedIn = false;
  let matchedPet: { name: string; recommendedSize: ProductSize; species: PetType } | null = null;

  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore.getAll().some((c) => c.name.startsWith("sb-"));

  if (hasAuthCookie) {
    const sessionSb = await createSessionServerClient();
    if (sessionSb) {
      const {
        data: { user },
      } = await sessionSb.auth.getUser();
      isSignedIn = Boolean(user);
      if (user && product.category === "clothing") {
        const { data: petsData } = await sessionSb
          .from("pet_profiles")
          .select("name, species, recommended_size")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        const pets = (petsData ?? []) as unknown as Array<
          Pick<PetProfileRow, "name" | "species" | "recommended_size">
        >;
        const match = pets.find(
          (pet) =>
            pet.recommended_size &&
            product.pet_types.includes(pet.species) &&
            (product.product_variants ?? []).some(
              (v) => v.size === pet.recommended_size && v.stock_qty > 0,
            ),
        );
        if (match && match.recommended_size) {
          matchedPet = {
            name: match.name,
            recommendedSize: match.recommended_size,
            species: match.species,
          };
        }
      }
    }
  }

  const ratingMap = product.rating_summary
    ? { [product.id]: product.rating_summary }
    : await getProductRatingSummaries([product.id]);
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
        locale={locale}
      />
    </>
  );
}
