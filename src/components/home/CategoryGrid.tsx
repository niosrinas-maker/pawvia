import { Shirt, Ribbon, Bone, Utensils, BedDouble, Sparkles, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { categoryToUrlSlug } from "@/lib/config";
import type { ProductCategory } from "@/types/db";

const CATEGORIES = [
  { key: "clothing", icon: Shirt, accent: "bg-peach" },
  { key: "collars_leashes", icon: Ribbon, accent: "bg-[#F9E3EC]" },
  { key: "toys", icon: Bone, accent: "bg-[#F5EFE6]" },
  { key: "bowls_feeders", icon: Utensils, accent: "bg-peach" },
  { key: "beds_grooming", icon: BedDouble, accent: "bg-[#F9E3EC]" },
  { key: "accessories", icon: Sparkles, accent: "bg-[#F5EFE6]" },
] as const;

export function CategoryGrid({
  counts,
}: {
  counts?: Partial<Record<ProductCategory, number>>;
}) {
  const t = useTranslations("home");
  const tNav = useTranslations("nav");

  const visibleCategories = counts
    ? CATEGORIES.filter(({ key }) => (counts[key] ?? 0) > 0)
    : CATEGORIES;

  if (visibleCategories.length === 0) {
    return null;
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 text-start sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
            {t("categoriesTitle")}
          </h2>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
            {t("categoriesSubtitle")}
          </p>
        </div>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {visibleCategories.map(({ key, icon: Icon, accent }) => (
          <Link
            key={key}
            href={`/shop/${categoryToUrlSlug(key)}`}
            className="group flex flex-col items-center justify-between gap-3 rounded-[24px] border border-chocolate/8 bg-white p-5 text-center shadow-paw-soft transition-all duration-200 hover:-translate-y-1 hover:shadow-paw-card"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-full ${accent} text-chocolate transition-transform duration-200 group-hover:scale-105`}
            >
              <Icon className="h-6 w-6 text-blush-deep" aria-hidden="true" />
            </span>
            <span className="font-display text-sm font-bold leading-snug text-chocolate">
              {tNav(`categories.${key}`)}
            </span>
            <ArrowRight
              className="h-4 w-4 text-chocolate-soft transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
