import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { renderSafeMarkdown } from "@/lib/markdown";
import { buildStoreMetadata, getSiteUrl, serializeJsonLd } from "@/lib/seo";
import { getCareArticleBySlug } from "@/lib/supabase/care";
import { ProductCard } from "@/components/ui/ProductCard";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const article = await getCareArticleBySlug(slug);
  if (!article) {
    return buildStoreMetadata({
      locale,
      path: `/care-corner/${slug}`,
      title: locale === "ar" ? "المقال غير موجود" : "Article Not Found",
      description:
        locale === "ar"
          ? "لم يتم العثور على هذا المقال في ركن العناية."
          : "This Care Corner article could not be found at Pawvia Kuwait.",
      robots: { index: false, follow: true },
    });
  }

  const isArabic = locale === "ar";
  const title = isArabic ? article.title_ar : article.title_en;
  const description = isArabic ? article.excerpt_ar : article.excerpt_en;

  return buildStoreMetadata({
    locale,
    path: `/care-corner/${slug}`,
    title,
    description,
    ogType: "article",
    publishedTime: article.published_at ?? article.created_at,
    modifiedTime: article.updated_at,
    ...(article.cover_url
      ? {
          explicitImage: {
            url: article.cover_url,
            alt: title,
          },
        }
      : {}),
  });
}

export default async function CareArticleDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("care");
  const article = await getCareArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const isArabic = locale === "ar";
  const title = isArabic ? article.title_ar : article.title_en;
  const excerpt = isArabic ? article.excerpt_ar : article.excerpt_en;
  const body = isArabic ? article.body_ar : article.body_en;
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description: excerpt,
    image: article.cover_url ? [`${siteUrl}${article.cover_url}`] : undefined,
    datePublished: article.published_at ?? article.created_at,
    dateModified: article.updated_at,
    author: { "@type": "Organization", name: "Pawvia Kuwait" },
  };

  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:px-6 lg:px-8 text-start">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <article className="mx-auto max-w-3xl space-y-6 rounded-[28px] border border-chocolate/10 bg-white p-6 shadow-paw-card sm:p-10">
        <Link
          href="/care-corner"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-berry hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          <span>{t("backToCorner")}</span>
        </Link>

        <h1 className="font-display text-3xl font-bold leading-tight text-chocolate sm:text-4xl">
          {title}
        </h1>
        <p className="text-base text-chocolate-soft">{excerpt}</p>

        {article.cover_url && (
          <div className="relative aspect-[16/9] overflow-hidden rounded-[22px] bg-peach">
            <Image
              src={article.cover_url}
              alt={title}
              fill
              preload
              fetchPriority="high"
              sizes="(max-width: 768px) 100vw, 896px"
              className="object-cover"
            />
          </div>
        )}

        <div className="pt-2 text-base">{renderSafeMarkdown(body)}</div>
      </article>

      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-chocolate">{t("relatedProducts")}</h2>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {DEMO_PRODUCTS.slice(0, 3).map((prod) => (
            <ProductCard key={prod.id} product={prod} locale={locale} />
          ))}
        </div>
      </section>
    </main>
  );
}
