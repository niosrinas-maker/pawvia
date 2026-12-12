import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { resolveImageUrl } from "@/lib/images";
import { isLivePaymentConfigured } from "@/lib/payments";
import { getProductBySlug } from "@/lib/supabase/catalog";
import { getProductRatingSummaries } from "@/lib/supabase/ratings";
import { createPublicServerClient, createSessionServerClient } from "@/lib/supabase/server";
import type { PetProfileRow, PetType, ProductSize, ReviewRow } from "@/types/db";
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
    return { title: "Product Not Found" };
  }

  const isArabic = locale === "ar";
  const title = isArabic ? product.name_ar : product.name_en;
  const description = isArabic ? product.description_ar : product.description_en;
  const imageUrl = isPlaceholderImageEntry(product.images.main)
    ? "/brand/pawvia-logo.jpg"
    : resolveImageUrl(product.images.main);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: imageUrl }],
    },
    alternates: {
      canonical: `/${locale}/product/${slug}`,
      languages: {
        en: `/en/product/${slug}`,
        ar: `/ar/product/${slug}`,
      },
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const { product, bundlePartners, relatedProducts } = await getProductBySlug(slug);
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

  // Single source of truth for ratings: SQL view product_rating_summary (avoid duplicate query if already attached)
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

  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;
  const description = isArabic ? product.description_ar : product.description_en;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const effectivePrice =
    typeof product.sale_price_kwd === "number" && product.sale_price_kwd < product.price_kwd
      ? product.sale_price_kwd
      : product.price_kwd;

  const totalStock = (product.product_variants ?? []).reduce((s, v) => s + v.stock_qty, 0);
  const imagePath = isPlaceholderImageEntry(product.images.main)
    ? "/brand/pawvia-logo.jpg"
    : resolveImageUrl(product.images.main);

  const reviewCount = ratingSummary?.review_count ?? 0;
  const avgRating = reviewCount >= 1 && ratingSummary ? ratingSummary.avg_rating : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    description,
    sku: product.sku,
    image: imagePath.startsWith("http") ? imagePath : `${siteUrl}${imagePath}`,
    ...(avgRating !== null && reviewCount >= 1
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: avgRating,
            reviewCount,
          },
        }
      : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: "KWD",
      price: effectivePrice.toFixed(3),
      availability:
        totalStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${siteUrl}/${locale}/product/${product.slug}`,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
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
