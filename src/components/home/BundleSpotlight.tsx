"use client";

import { useState } from "react";
import { Plus, ShoppingBag, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { resolveImageUrl } from "@/lib/images";
import {
  buildCartItemPayload,
  calculateBundleDiscount,
  resolveVariantPrices,
  roundKwd,
} from "@/lib/pricing";
import type { BundleSpotlightPair } from "@/lib/supabase/collections";
import { useShopStore } from "@/store/shop";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { useToast } from "@/components/ui/Toast";
import { resolveChosenVariant, VariantPicker } from "@/components/product/VariantPicker";

interface BundleSpotlightProps {
  pairs: BundleSpotlightPair[];
  locale: AppLocale | string;
}

function pickDefaultInStockVariant(product: ProductWithVariants): ProductVariantRow | null {
  const variants = product.product_variants ?? [];
  return variants.find((v) => v.stock_qty > 0) ?? variants[0] ?? null;
}

function doesItemNeedExplicitSelection(product: ProductWithVariants, colorHex: string): boolean {
  const { requiresExplicitSize } = resolveChosenVariant(product, colorHex, "");
  return requiresExplicitSize;
}

export function BundleSpotlight({ pairs, locale }: BundleSpotlightProps) {
  const t = useTranslations("home");
  const tCommon = useTranslations("common");
  const tProduct = useTranslations("product");
  const { toast } = useToast();
  const addToCart = useShopStore((s) => s.addToCart);
  const openCartDrawer = useShopStore((s) => s.openCartDrawer);
  const isArabic = locale === "ar";

  const [configuringPair, setConfiguringPair] = useState<BundleSpotlightPair | null>(null);
  const [primaryColor, setPrimaryColor] = useState("");
  const [primarySize, setPrimarySize] = useState("");
  const [partnerColor, setPartnerColor] = useState("");
  const [partnerSize, setPartnerSize] = useState("");

  const visiblePairs = pairs.slice(0, 3);
  if (visiblePairs.length === 0) {
    return null;
  }

  const commitBundleAdd = (
    pair: BundleSpotlightPair,
    primaryVariant: ProductVariantRow | null,
    partnerVariant: ProductVariantRow | null,
  ) => {
    const primaryImage = isPlaceholderImageEntry(pair.product.images.main)
      ? ""
      : resolveImageUrl(pair.product.images.main);
    const partnerImage = isPlaceholderImageEntry(pair.partner.images.main)
      ? ""
      : resolveImageUrl(pair.partner.images.main);

    addToCart(
      buildCartItemPayload({
        product: pair.product,
        variant: primaryVariant,
        imageUrl: primaryImage,
      }),
    );

    addToCart(
      buildCartItemPayload({
        product: pair.partner,
        variant: partnerVariant,
        imageUrl: partnerImage,
      }),
    );

    setConfiguringPair(null);
    openCartDrawer();
    toast(
      t("bundleAddedBoth", {
        primary: isArabic ? pair.product.name_ar : pair.product.name_en,
        partner: isArabic ? pair.partner.name_ar : pair.partner.name_en,
      }),
    );
  };

  const handleAddBoth = (pair: BundleSpotlightPair) => {
    const primaryDefault = pickDefaultInStockVariant(pair.product);
    const partnerDefault = pickDefaultInStockVariant(pair.partner);
    const pColor = primaryDefault?.color_hex ?? "";
    const partColor = partnerDefault?.color_hex ?? "";

    const primaryNeedsChoice = doesItemNeedExplicitSelection(pair.product, pColor);
    const partnerNeedsChoice = doesItemNeedExplicitSelection(pair.partner, partColor);

    if (primaryNeedsChoice || partnerNeedsChoice) {
      setPrimaryColor(pColor);
      setPrimarySize(primaryNeedsChoice ? "" : (primaryDefault?.size ?? ""));
      setPartnerColor(partColor);
      setPartnerSize(partnerNeedsChoice ? "" : (partnerDefault?.size ?? ""));
      setConfiguringPair(pair);
      return;
    }

    commitBundleAdd(pair, primaryDefault, partnerDefault);
  };

  const modalPrimaryResolved = configuringPair
    ? resolveChosenVariant(configuringPair.product, primaryColor, primarySize)
    : null;
  const modalPartnerResolved = configuringPair
    ? resolveChosenVariant(configuringPair.partner, partnerColor, partnerSize)
    : null;
  const modalMissingChoice = Boolean(
    configuringPair &&
      ((modalPrimaryResolved?.requiresExplicitSize && !modalPrimaryResolved.chosenVariant) ||
        (modalPartnerResolved?.requiresExplicitSize && !modalPartnerResolved.chosenVariant)),
  );
  const modalOutOfStock = Boolean(
    (modalPrimaryResolved?.chosenVariant && modalPrimaryResolved.chosenVariant.stock_qty <= 0) ||
      (modalPartnerResolved?.chosenVariant && modalPartnerResolved.chosenVariant.stock_qty <= 0),
  );

  return (
    <section
      aria-labelledby="bundle-spotlight-heading"
      data-testid="bundle-spotlight"
      className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="text-start">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso">
          <Sparkles className="h-3.5 w-3.5 text-berry" aria-hidden="true" />
          <span>{t("bundleSpotlightTitle")}</span>
        </div>
        <h2
          id="bundle-spotlight-heading"
          className="mt-2 font-display text-2xl font-bold text-espresso sm:text-3xl"
        >
          {t("bundleSpotlightTitle")}
        </h2>
        <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">
          {t("bundleSpotlightSubtitle")}
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-3">
        {visiblePairs.map((pair) => {
          const primaryName = isArabic ? pair.product.name_ar : pair.product.name_en;
          const partnerName = isArabic ? pair.partner.name_ar : pair.partner.name_en;
          const primaryVariant = pickDefaultInStockVariant(pair.product);
          const partnerVariant = pickDefaultInStockVariant(pair.partner);
          const primaryPrice = resolveVariantPrices(pair.product, primaryVariant).effectivePriceKwd;
          const partnerPrice = resolveVariantPrices(pair.partner, partnerVariant).effectivePriceKwd;
          const combinedPrice = roundKwd(primaryPrice + partnerPrice);

          const { bundleDiscountKwd } = calculateBundleDiscount([
            {
              productId: pair.product.id,
              unitPriceKwd: primaryPrice,
              quantity: 1,
              bundleWith: pair.product.bundle_with,
              bundleDiscountPercent: pair.discountPercent,
            },
            {
              productId: pair.partner.id,
              unitPriceKwd: partnerPrice,
              quantity: 1,
              bundleWith: pair.partner.bundle_with,
              bundleDiscountPercent: pair.partner.bundle_discount_percent,
            },
          ]);

          const bundleFinalPrice = roundKwd(Math.max(0, combinedPrice - bundleDiscountKwd));

          return (
            <article
              key={`${pair.product.id}-${pair.partner.id}`}
              className="flex flex-col rounded-[24px] border border-espresso/10 bg-white p-5 shadow-paw-card"
            >
              {/* Paired Images */}
              <div className="relative grid grid-cols-2 gap-3">
                <Link
                  href={`/product/${pair.product.slug}`}
                  className="relative aspect-[4/5] overflow-hidden rounded-[18px] bg-peach/50"
                >
                  {isPlaceholderImageEntry(pair.product.images.main) ? (
                    <ProductPlaceholder category={pair.product.category} label={primaryName} />
                  ) : (
                    <CroppedImage
                      entry={pair.product.images.main}
                      alt={primaryName}
                      sizes="(max-width: 1024px) 44vw, 180px"
                    />
                  )}
                </Link>

                <Link
                  href={`/product/${pair.partner.slug}`}
                  className="relative aspect-[4/5] overflow-hidden rounded-[18px] bg-peach/50"
                >
                  {isPlaceholderImageEntry(pair.partner.images.main) ? (
                    <ProductPlaceholder category={pair.partner.category} label={partnerName} />
                  ) : (
                    <CroppedImage
                      entry={pair.partner.images.main}
                      alt={partnerName}
                      sizes="(max-width: 1024px) 44vw, 180px"
                    />
                  )}
                </Link>

                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 start-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-espresso/15 bg-cream text-espresso shadow-paw-soft rtl:translate-x-1/2"
                >
                  <Plus className="h-4 w-4" />
                </span>
              </div>

              {/* Savings & Titles */}
              <div className="mt-4 flex flex-1 flex-col text-start">
                <span className="inline-flex w-fit rounded-full bg-peach px-3 py-1 text-xs font-bold text-espresso">
                  {t("bundleComboSave", {
                    amount: formatKWD(bundleDiscountKwd, locale),
                    percent: pair.discountPercent,
                  })}
                </span>

                <h3 className="mt-2.5 font-display text-base font-bold leading-snug text-espresso">
                  <Link href={`/product/${pair.product.slug}`} className="hover:underline">
                    {primaryName}
                  </Link>{" "}
                  <span className="text-berry">+</span>{" "}
                  <Link href={`/product/${pair.partner.slug}`} className="hover:underline">
                    {partnerName}
                  </Link>
                </h3>

                <div className="mt-auto pt-4">
                  <div className="mb-3 flex flex-wrap items-baseline gap-2" dir="ltr">
                    <span className="font-display text-xl font-bold text-espresso">
                      {formatKWD(bundleFinalPrice, locale)}
                    </span>
                    <span className="text-xs font-semibold text-chocolate-soft line-through">
                      {formatKWD(combinedPrice, locale)}
                    </span>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => handleAddBoth(pair)}
                    data-testid={`bundle-add-both-${pair.product.slug}`}
                  >
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>{t("bundleAddBoth")}</span>
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {configuringPair && (
        <Modal
          open={Boolean(configuringPair)}
          onClose={() => setConfiguringPair(null)}
          title={t("bundleSpotlightTitle")}
          closeLabel={tCommon("close")}
        >
          <div className="max-h-[75vh] space-y-5 overflow-y-auto px-0.5 text-start">
            <div className="rounded-[18px] border border-espresso/10 bg-cream/60 p-4">
              <p className="mb-2.5 font-display text-sm font-bold text-espresso">
                {isArabic ? configuringPair.product.name_ar : configuringPair.product.name_en}
              </p>
              <VariantPicker
                product={configuringPair.product}
                locale={locale}
                selectedColor={primaryColor}
                onColorChange={(hex) => {
                  setPrimaryColor(hex);
                  setPrimarySize("");
                }}
                selectedSize={primarySize}
                onSizeChange={setPrimarySize}
                compact
              />
            </div>

            {(configuringPair.partner.product_variants?.length ?? 0) > 1 && (
              <div className="rounded-[18px] border border-espresso/10 bg-cream/60 p-4">
                <p className="mb-2.5 font-display text-sm font-bold text-espresso">
                  {isArabic ? configuringPair.partner.name_ar : configuringPair.partner.name_en}
                </p>
                <VariantPicker
                  product={configuringPair.partner}
                  locale={locale}
                  selectedColor={partnerColor}
                  onColorChange={(hex) => {
                    setPartnerColor(hex);
                    setPartnerSize("");
                  }}
                  selectedSize={partnerSize}
                  onSizeChange={setPartnerSize}
                  compact
                />
              </div>
            )}

            <Button
              variant="primary"
              size="md"
              className="w-full"
              disabled={modalMissingChoice || modalOutOfStock}
              onClick={() =>
                commitBundleAdd(
                  configuringPair,
                  modalPrimaryResolved?.chosenVariant ?? null,
                  modalPartnerResolved?.chosenVariant ?? null,
                )
              }
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>
                {modalOutOfStock
                  ? tProduct("outOfStock")
                  : modalMissingChoice
                    ? tProduct("selectSizeCta")
                    : t("bundleAddBoth")}
              </span>
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
