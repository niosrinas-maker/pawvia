"use client";

import { useState } from "react";
import { ChevronDown, Ruler } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { formatDimensionsPair, type DimensionUnit } from "@/lib/format/dimensions";
import { formatExpressCutoffTime } from "@/lib/format/shipping";
import type { ProductSize, ProductWithVariants, StoreSettingsBundle } from "@/types/db";

interface ProductStoryTabsProps {
  product: ProductWithVariants;
  locale: AppLocale | string;
  settings: StoreSettingsBundle;
  unit: DimensionUnit;
  onOpenSizeFinder: () => void;
  showSizeFinderButton?: boolean;
}

const SIZE_ORDER: ProductSize[] = ["XS", "S", "M", "L", "XL"];

export function ProductStoryTabs({
  product,
  locale,
  settings,
  unit,
  onOpenSizeFinder,
  showSizeFinderButton = false,
}: ProductStoryTabsProps) {
  const t = useTranslations("pdp");
  const isArabic = locale === "ar";

  const highlights = isArabic ? product.highlights_ar ?? [] : product.highlights_en ?? [];
  const description = isArabic ? product.description_ar : product.description_en;
  const materials = isArabic ? product.materials_ar : product.materials_en;
  const care = isArabic ? product.care_ar : product.care_en;

  const sizeChartEntries = SIZE_ORDER.map((sz) => ({
    size: sz,
    measurements: product.size_chart?.[sz] ?? null,
  })).filter(
    (item) =>
      item.measurements &&
      (item.measurements.neck_cm || item.measurements.chest_cm || item.measurements.back_length_cm),
  );

  const dimensionVariants = (product.product_variants ?? []).filter(
    (v) => v.dimension_label || (typeof v.length_cm === "number" && v.length_cm > 0),
  );

  const hasBenefitsTab = highlights.length > 0 || Boolean(description?.trim());
  const hasCareTab = Boolean(materials?.trim() || care?.trim());
  const hasSizingTab = sizeChartEntries.length > 0 || dimensionVariants.length > 0;

  const freeThresholdStr = formatKWD(settings.delivery.free_threshold_kwd, locale);
  const standardFeeStr = formatKWD(settings.delivery.standard_fee_kwd, locale);

  const tabs = [
    hasBenefitsTab
      ? {
          id: "benefits" as const,
          title: t("tabBenefits"),
          content: (
            <div className="space-y-3 text-sm leading-relaxed text-chocolate-soft text-start">
              {highlights.length > 0 && (
                <ul className="space-y-2">
                  {highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blush-deep"
                      />
                      <span className="font-medium text-espresso">{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {description && <p>{description}</p>}
            </div>
          ),
        }
      : null,
    hasCareTab
      ? {
          id: "care" as const,
          title: t("tabCare"),
          content: (
            <div className="space-y-3 text-sm leading-relaxed text-chocolate-soft text-start">
              {materials && (
                <div>
                  <p className="font-display font-bold text-espresso">{t("materialsHeading")}</p>
                  <p className="mt-1">{materials}</p>
                </div>
              )}
              {care && (
                <div>
                  <p className="font-display font-bold text-espresso">{t("careHeading")}</p>
                  <p className="mt-1">{care}</p>
                </div>
              )}
            </div>
          ),
        }
      : null,
    hasSizingTab
      ? {
          id: "sizing" as const,
          title: t("tabSizing"),
          content: (
            <div className="space-y-4 text-start">
              {sizeChartEntries.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-espresso/15 text-chocolate-soft">
                        <th className="py-2 pe-3 font-bold text-start">Size</th>
                        <th className="py-2 px-3 font-bold text-start">Neck (cm)</th>
                        <th className="py-2 px-3 font-bold text-start">Chest (cm)</th>
                        <th className="py-2 ps-3 font-bold text-start">Back (cm)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-espresso/8">
                      {sizeChartEntries.map((row) => (
                        <tr key={row.size}>
                          <td className="py-2 pe-3 font-bold text-espresso">{row.size}</td>
                          <td className="py-2 px-3 text-chocolate-soft" dir="ltr">
                            {row.measurements?.neck_cm ?? "—"}
                          </td>
                          <td className="py-2 px-3 text-chocolate-soft" dir="ltr">
                            {row.measurements?.chest_cm ?? "—"}
                          </td>
                          <td className="py-2 ps-3 text-chocolate-soft" dir="ltr">
                            {row.measurements?.back_length_cm ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {dimensionVariants.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-espresso">{t("dimensionsLabel")}</p>
                  <div className="divide-y divide-espresso/8 rounded-[14px] border border-espresso/10 bg-cream/60 px-3">
                    {dimensionVariants.map((v) => {
                      const fmt = formatDimensionsPair({
                        lengthCm: v.length_cm,
                        widthCm: v.width_cm,
                        heightCm: v.height_cm,
                        dimensionLabel: v.dimension_label,
                        unit,
                        locale,
                      });
                      return (
                        <div key={v.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                          <span className="font-bold text-espresso">{v.size}</span>
                          <span className="text-chocolate-soft">
                            <bdi dir="ltr">{fmt.primary}</bdi>
                            {fmt.secondary ? (
                              <span className="ms-1.5 text-[11px]">
                                (<bdi dir="ltr">{fmt.secondary}</bdi>)
                              </span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {showSizeFinderButton && (
                <button
                  type="button"
                  onClick={onOpenSizeFinder}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-peach px-4 py-1.5 text-xs font-bold text-espresso hover:bg-rose/40 cursor-pointer"
                >
                  <Ruler className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
                  <span>{t("findMySize")}</span>
                </button>
              )}
            </div>
          ),
        }
      : null,
    {
      id: "delivery" as const,
      title: t("tabDelivery"),
      content: (
        <div className="space-y-2.5 text-sm leading-relaxed text-chocolate-soft text-start">
          <p>
            {isArabic
              ? `التوصيل القياسي داخل الكويت بقيمة ${standardFeeStr} ومجاني للطلبات فوق ${freeThresholdStr}.`
              : `Standard Kuwait delivery is ${standardFeeStr} and complimentary on orders above ${freeThresholdStr}.`}
          </p>
          {settings.express.enabled && product.express_eligible && (
            <p className="font-semibold text-espresso">
              {t("expressBeforeCutoff", {
                cutoff: formatExpressCutoffTime(settings.express.cutoff_time, locale),
              })}{" "}
              (+
              {formatKWD(settings.express.fee_kwd, locale)})
            </p>
          )}
          <div className="flex flex-wrap gap-4 pt-1 text-xs font-bold text-blush-deep">
            <Link href="/shipping" className="hover:underline">
              {isArabic ? "تفاصيل الشحن والتوصيل" : "Kuwait Shipping Policy"}
            </Link>
            <Link href="/returns" className="hover:underline">
              {isArabic ? "سياسة الاستبدال خلال 7 أيام" : "Returns & Size Exchange Policy"}
            </Link>
          </div>
        </div>
      ),
    },
  ].filter((tItem): tItem is NonNullable<typeof tItem> => tItem !== null);

  const [activeTab, setActiveTab] = useState<string>(tabs[0]?.id ?? "delivery");

  return (
    <div data-testid="pdp-story-tabs" className="rounded-[22px] border border-espresso/10 bg-white shadow-paw-soft">
      {/* Desktop Horizontal Tabs */}
      <div className="hidden md:block p-5">
        <div role="tablist" aria-label={t("tabBenefits")} className="flex flex-wrap gap-2 border-b border-espresso/10 pb-3">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "min-h-[40px] rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                  selected
                    ? "bg-espresso text-cream"
                    : "bg-peach/65 text-espresso hover:bg-peach",
                )}
              >
                {tab.title}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="pt-4">
          {tabs.find((tItem) => tItem.id === activeTab)?.content ?? tabs[0]?.content}
        </div>
      </div>

      {/* Mobile Accordions */}
      <div className="divide-y divide-espresso/10 px-5 md:hidden">
        {tabs.map((tab) => {
          const open = activeTab === tab.id;
          return (
            <div key={tab.id} className="py-4">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setActiveTab(open ? "" : tab.id)}
                className="flex w-full items-center justify-between gap-3 font-display text-base font-bold text-espresso text-start cursor-pointer"
              >
                <span>{tab.title}</span>
                <ChevronDown
                  className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")}
                  aria-hidden="true"
                />
              </button>
              {open && <div className="mt-3">{tab.content}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
