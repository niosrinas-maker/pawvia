import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { shouldShowDemoContent } from "@/lib/env";
import type { ProductWithVariants } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { ProductCard } from "@/components/ui/ProductCard";

interface FeaturedSectionProps {
  products: ProductWithVariants[];
  source: "supabase" | "demo";
  locale: AppLocale | string;
}

export function FeaturedSection({ products, source, locale }: FeaturedSectionProps) {
  const t = useTranslations("home");
  const tCommon = useTranslations("common");

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="text-start">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
              {t("featuredTitle")}
            </h2>
            {source === "demo" &&
              shouldShowDemoContent() &&
              process.env.NODE_ENV === "development" && (
                <Badge variant="neutral">{tCommon("demoBadge")}</Badge>
              )}
          </div>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
            {t("featuredSubtitle")}
          </p>
        </div>

        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-peach px-4 py-2 text-sm font-bold text-chocolate transition-colors hover:bg-blush/50 sm:self-auto"
        >
          <span>{tCommon("viewAll")}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} locale={locale} />
        ))}
      </div>
    </section>
  );
}
