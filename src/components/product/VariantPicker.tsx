"use client";

import type { RefObject } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { localizeColorName } from "@/lib/format/colors";
import { formatDimensionsPair, type DimensionUnit } from "@/lib/format/dimensions";
import { resolveVariantPrices } from "@/lib/pricing";
import { getCategoryVariantSchema } from "@/lib/variants";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";
import { Price } from "@/components/ui/Price";
import { Swatch } from "@/components/ui/Swatch";

export function isSingleOptionProduct(
  variants: ProductVariantRow[],
  variantsForColor: ProductVariantRow[],
): boolean {
  return (
    variants.length <= 1 ||
    (variantsForColor.length === 1 &&
      (variantsForColor[0]?.size === "One Size" ||
        variantsForColor[0]?.size === "Adjustable (One Size)"))
  );
}

export function resolveChosenVariant(
  product: ProductWithVariants,
  selectedColor: string,
  selectedSize: string,
): {
  variantsForColor: ProductVariantRow[];
  singleOptionOnly: boolean;
  requiresExplicitSize: boolean;
  chosenVariant: ProductVariantRow | null;
  selectedColorVariant: ProductVariantRow | null;
} {
  const variants = product.product_variants ?? [];
  const defaultVariant = variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
  const optionSchema = getCategoryVariantSchema(product.category);
  const isClothing = product.category === "clothing";

  const variantsForColor = variants.filter((v) =>
    selectedColor ? v.color_hex === selectedColor : true,
  );
  const singleOptionOnly = isSingleOptionProduct(variants, variantsForColor);
  const requiresExplicitSize =
    (isClothing || optionSchema.requiresExplicitSelection) &&
    !singleOptionOnly &&
    variantsForColor.length > 1;

  const uniqueColors = Array.from(new Map(variants.map((v) => [v.color_hex, v])).values());
  const selectedColorVariant =
    variantsForColor[0] ??
    uniqueColors.find((v) => v.color_hex === selectedColor) ??
    defaultVariant ??
    variants[0] ??
    null;

  const chosenVariant =
    variantsForColor.find((v) => v.size === selectedSize) ??
    (requiresExplicitSize
      ? null
      : (variantsForColor.find((v) => v.stock_qty > 0) ??
        variantsForColor[0] ??
        defaultVariant));

  return {
    variantsForColor,
    singleOptionOnly,
    requiresExplicitSize,
    chosenVariant,
    selectedColorVariant,
  };
}

interface VariantPickerProps {
  product: ProductWithVariants;
  locale: AppLocale | string;
  selectedColor: string;
  onColorChange: (hex: string) => void;
  selectedSize: string;
  onSizeChange: (size: string) => void;
  unit?: DimensionUnit;
  onUnitChange?: (unit: DimensionUnit) => void;
  compact?: boolean;
  hidePriceHeader?: boolean;
  sizeChipsRef?: RefObject<HTMLDivElement | null>;
}

export function VariantPicker({
  product,
  locale,
  selectedColor,
  onColorChange,
  selectedSize,
  onSizeChange,
  unit = "in",
  onUnitChange,
  compact = false,
  hidePriceHeader = false,
  sizeChipsRef,
}: VariantPickerProps) {
  const t = useTranslations("product");
  const tPdp = useTranslations("pdp");
  const isArabic = locale === "ar";
  const variants = product.product_variants ?? [];
  const optionSchema = getCategoryVariantSchema(product.category);

  const uniqueColors = Array.from(new Map(variants.map((v) => [v.color_hex, v])).values());

  const {
    variantsForColor,
    singleOptionOnly,
    requiresExplicitSize,
    chosenVariant,
    selectedColorVariant,
  } = resolveChosenVariant(product, selectedColor, selectedSize);

  const activeSku = chosenVariant?.sku ?? selectedColorVariant?.sku ?? product.sku;
  const activeStock = chosenVariant?.stock_qty ?? null;
  const lowThreshold = chosenVariant?.low_stock_threshold ?? 3;
  const variantPrice = resolveVariantPrices(product, chosenVariant);

  const hasDimensionVariants = variantsForColor.some(
    (v) => v.dimension_label || (typeof v.length_cm === "number" && v.length_cm > 0),
  );

  return (
    <div className={cn("text-start", compact ? "space-y-3.5" : "space-y-4")}>
      {/* Price + Stock State + SKU Header (shown in Quick Add; PDP can show own buy box header or share) */}
      {!hidePriceHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Price
            priceKwd={variantPrice.basePriceKwd}
            salePriceKwd={variantPrice.salePriceKwd}
            locale={locale}
            size={compact ? "md" : "lg"}
          />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {chosenVariant ? (
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-bold",
                  activeStock === 0
                    ? "bg-danger/10 text-danger"
                    : activeStock !== null && activeStock <= lowThreshold
                      ? "bg-warning/15 text-espresso"
                      : "bg-success/15 text-espresso",
                )}
              >
                {activeStock === 0
                  ? t("outOfStock")
                  : activeStock !== null && activeStock <= lowThreshold
                    ? t("onlyLeft", { count: activeStock })
                    : t("inStock")}
              </span>
            ) : (
              requiresExplicitSize && (
                <span className="rounded-full bg-peach px-2.5 py-0.5 font-semibold text-espresso">
                  {t("selectSizeCta")}
                </span>
              )
            )}
            <span className="font-mono text-[11px] text-chocolate-soft" dir="ltr">
              {t("skuLabel")}: {activeSku}
            </span>
          </div>
        </div>
      )}

      {/* Color Swatches */}
      {uniqueColors.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("colorLabel")}:{" "}
            <span className="text-espresso">
              {selectedColorVariant
                ? localizeColorName(selectedColorVariant.color_name, locale)
                : ""}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {uniqueColors.map((v) => {
              const colorLabel = localizeColorName(v.color_name, locale);
              return (
                <Swatch
                  key={v.id}
                  colorHex={v.color_hex}
                  size={compact ? "sm" : "md"}
                  label={isArabic ? `اختيار اللون: ${colorLabel}` : `Select color: ${colorLabel}`}
                  selected={selectedColor === v.color_hex}
                  onClick={() => onColorChange(v.color_hex)}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Size / Dimension Pills (hidden when single variant) */}
      {!singleOptionOnly && variantsForColor.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              {hasDimensionVariants
                ? tPdp("dimensionsLabel")
                : isArabic
                  ? optionSchema.optionLabelAr
                  : optionSchema.optionLabelEn}
              :{" "}
              <span className="text-espresso">
                {chosenVariant?.size ?? (requiresExplicitSize ? tPdp("chooseSizeHint") : "")}
              </span>
            </p>

            {hasDimensionVariants && onUnitChange && (
              <div className="inline-flex items-center gap-1 rounded-full border border-espresso/15 bg-cream p-0.5 text-[11px] font-bold">
                {(["in", "cm"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => onUnitChange(u)}
                    className={cn(
                      "min-h-[30px] rounded-full px-2.5 py-0.5 uppercase cursor-pointer transition-colors",
                      unit === u ? "bg-espresso text-cream" : "text-espresso hover:bg-peach",
                    )}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div ref={sizeChipsRef} className="flex flex-wrap gap-2">
            {variantsForColor.map((v) => {
              const isOut = v.stock_qty <= 0;
              const active = chosenVariant?.id === v.id;
              const dimFmt =
                v.dimension_label || (typeof v.length_cm === "number" && v.length_cm > 0)
                  ? formatDimensionsPair({
                      lengthCm: v.length_cm,
                      widthCm: v.width_cm,
                      heightCm: v.height_cm,
                      dimensionLabel: v.dimension_label,
                      unit,
                      locale,
                    })
                  : null;

              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={isOut}
                  aria-pressed={active}
                  onClick={() => onSizeChange(v.size)}
                  data-testid={`variant-pill-${v.size}`}
                  className={cn(
                    "min-h-[44px] min-w-[52px] rounded-full border px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep sm:text-sm",
                    active
                      ? "border-espresso bg-espresso text-cream shadow-paw-soft"
                      : "border-espresso/15 bg-white text-espresso hover:bg-peach",
                    isOut && "cursor-not-allowed opacity-40 line-through",
                  )}
                >
                  {dimFmt && dimFmt.primary ? (
                    <span className="flex flex-col items-center leading-tight">
                      <bdi dir="ltr">{dimFmt.primary}</bdi>
                      {dimFmt.secondary && (
                        <bdi
                          dir="ltr"
                          className={cn(
                            "text-[10px] font-medium",
                            active ? "text-cream/85" : "text-chocolate-soft",
                          )}
                        >
                          {dimFmt.secondary}
                        </bdi>
                      )}
                    </span>
                  ) : (
                    <span>{v.size}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
