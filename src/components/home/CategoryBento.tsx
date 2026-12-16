import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import type { BentoSize, CollectionRow } from "@/types/db";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";

interface CategoryBentoProps {
  collections: CollectionRow[];
  counts: Record<string, number>;
  locale: AppLocale | string;
  variant?: "full" | "compact";
}

function getDesktopSpanClasses(size: BentoSize, totalVisible: number, index: number): string {
  if (totalVisible === 1) {
    return "lg:col-span-12 lg:row-span-1";
  }
  if (totalVisible === 2) {
    return "lg:col-span-6 lg:row-span-1";
  }
  if (totalVisible === 3) {
    if (index === 0 || size === "hero") {
      return "lg:col-span-6 lg:row-span-2";
    }
    return "lg:col-span-6 lg:row-span-1";
  }

  switch (size) {
    case "hero":
      return "lg:col-span-6 lg:row-span-2";
    case "tall":
      return "lg:col-span-3 lg:row-span-2";
    case "wide":
      return "lg:col-span-6 lg:row-span-1";
    case "small":
    default:
      return "lg:col-span-3 lg:row-span-1";
  }
}

export async function CategoryBento({
  collections,
  counts,
  locale,
  variant = "full",
}: CategoryBentoProps) {
  const t = await getTranslations({ locale, namespace: "home" });
  const tCommon = await getTranslations({ locale, namespace: "common" });
  const isArabic = locale === "ar";

  const visibleCollections = collections.filter((col) => {
    if (!col.is_active) return false;
    if (!STORE_CONFIG.showEmptyCollections && (counts[col.slug] ?? 0) === 0) {
      return false;
    }
    return true;
  });

  if (visibleCollections.length === 0) {
    return null;
  }

  if (variant === "compact") {
    return (
      <section
        aria-label={t("bentoTitle")}
        data-testid="category-bento-compact"
        className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8"
      >
        <div className="flex items-center gap-2.5 overflow-x-auto pb-2 no-scrollbar sm:flex-wrap">
          {visibleCollections.map((col) => {
            const title = isArabic ? col.title_ar : col.title_en;
            const count = counts[col.slug] ?? 0;
            const href = col.href || `/collections/${col.slug}`;

            return (
              <Link
                key={col.id}
                href={href}
                prefetch={true}
                className="group inline-flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-full border border-espresso/12 bg-white px-3.5 py-2 text-start shadow-paw-soft transition-transform duration-200 hover:-translate-y-0.5 hover:border-espresso/25 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full bg-peach">
                  {col.image_url ? (
                    <Image
                      src={col.image_url}
                      alt={title}
                      fill
                      sizes="28px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[11px] font-bold text-espresso">
                      {title.slice(0, 1)}
                    </span>
                  )}
                </span>
                <span className="text-sm font-bold text-espresso whitespace-nowrap">
                  {title}
                </span>
                <span className="rounded-full bg-peach px-2 py-0.5 text-[11px] font-bold text-espresso">
                  {count}
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="bento-heading"
      data-testid="category-bento"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="text-start">
          <h2
            id="bento-heading"
            className="font-display text-2xl font-bold text-espresso sm:text-3xl"
          >
            {t("bentoTitle")}
          </h2>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
            {t("bentoSubtitle")}
          </p>
        </div>

        <Link
          href="/shop"
          prefetch={true}
          className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-full bg-peach px-4 py-2 text-sm font-bold text-espresso transition-colors hover:bg-rose/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep sm:self-auto"
        >
          <span>{tCommon("viewAll")}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-12 lg:grid-flow-dense lg:auto-rows-[195px]">
        {visibleCollections.map((col, index) => {
          const title = isArabic ? col.title_ar : col.title_en;
          const hook = isArabic ? col.hook_ar : col.hook_en;
          const count = counts[col.slug] ?? 0;
          const href = col.href || `/collections/${col.slug}`;
          const isFirst = index === 0;
          const spanClass = getDesktopSpanClasses(
            col.bento_size,
            visibleCollections.length,
            index,
          );

          return (
            <Link
              key={col.id}
              href={href}
              prefetch={true}
              data-testid={`bento-tile-${col.slug}`}
              className={cn(
                "group relative flex min-h-[175px] flex-col justify-end overflow-hidden rounded-[24px] border border-espresso/10 bg-peach/50 text-start shadow-paw-card transition-transform duration-300 ease-out hover:-translate-y-1 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100",
                isFirst ? "col-span-2 min-h-[220px]" : "col-span-1",
                spanClass,
              )}
            >
              {/* Background Image or Brand-Styled Illustration */}
              <div className="absolute inset-0">
                {col.image_url ? (
                  <Image
                    src={col.image_url}
                    alt={title}
                    fill
                    sizes={
                      col.bento_size === "hero" || isFirst
                        ? "(max-width: 1024px) 100vw, 50vw"
                        : col.bento_size === "wide"
                          ? "(max-width: 1024px) 50vw, 50vw"
                          : "(max-width: 1024px) 50vw, 25vw"
                    }
                    className="object-cover object-center transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                ) : (
                  <div className="h-full w-full transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                    <ProductPlaceholder
                      category={col.filter.category ?? "accessories"}
                      label={title}
                    />
                  </div>
                )}
              </div>

              {/* Espresso-to-transparent contrast scrim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-espresso/90 via-espresso/45 to-espresso/10"
              />

              {/* Tile Content */}
              <div className="relative z-10 flex flex-col gap-1.5 p-4 sm:p-6">
                <span className="inline-flex w-fit items-center rounded-full bg-cream/95 px-2.5 py-1 text-[11px] font-bold text-espresso shadow-sm">
                  {t("bentoCount", { count })}
                </span>

                <h3 className="mt-1 font-display text-xl font-bold leading-tight text-cream sm:text-2xl">
                  {title}
                </h3>

                {hook && (
                  <p className="line-clamp-2 max-w-[34ch] text-xs font-medium text-cream/90 sm:text-sm">
                    {hook}
                  </p>
                )}

                <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-cream sm:text-sm">
                  <span>{tCommon("shopNow")}</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
