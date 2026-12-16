"use client";

import type { RefObject } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { localizeColorName } from "@/lib/format/colors";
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
  compact?: boolean;
  sizeChipsRef?: RefObject<HTMLDivElement | null>;
}

export function VariantPicker({
  product,
  locale,
  selectedColor,
  onColorChange,
  selectedSize,
  onSizeChange,
  compact = false,
  sizeChipsRef,
}: VariantPickerProps) {
  const t = useTranslations("product");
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

  return (
    <div className={cn("text-start", compact ? "space-y-3.5" : "space-y-4")}>
      {/* Price + Stock State + SKU Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Price
          priceKwd={product.price_kwd}
          salePriceKwd={product.sale_price_kwd}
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
          <div className="flex flex-wrap items-center gap-2">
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

      {/* Size / Option Pills (hidden when single variant) */}
      {!singleOptionOnly && variantsForColor.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {isArabic ? optionSchema.optionLabelAr : optionSchema.optionLabelEn}
            {chosenVariant ? `: ${chosenVariant.size}` : ""}
          </p>
          <div ref={sizeChipsRef} className="flex flex-wrap gap-2">
            {variantsForColor.map((v) => {
              const isOut = v.stock_qty <= 0;
              const active = chosenVariant?.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={isOut}
                  aria-pressed={active}
                  onClick={() => onSizeChange(v.size)}
                  className={cn(
                    "min-h-[40px] min-w-[48px] rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-deep",
                    active
                      ? "border-espresso bg-espresso text-cream shadow-paw-soft"
                      : "border-espresso/15 bg-peach/50 text-espresso hover:bg-peach",
                    isOut && "cursor-not-allowed opacity-40 line-through",
                  )}
                >
                  {v.size}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
