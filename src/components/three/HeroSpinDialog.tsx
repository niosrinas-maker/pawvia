"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { AppLocale } from "@/lib/config";
import type { ProductWithVariants } from "@/types/db";
import { Modal } from "@/components/ui/Overlay";
import { Spin360Viewer, type SpinFrameItem } from "@/components/product/Spin360Viewer";
import { buildOrderedGallerySlides } from "@/components/product/ProductGallery";

export default function HeroSpinDialog({
  open,
  onClose,
  product,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  product: ProductWithVariants;
  locale: AppLocale | string;
}) {
  const tCommon = useTranslations("common");
  const isArabic = locale === "ar";
  const name = isArabic ? product.name_ar : product.name_en;

  const spinFrames = useMemo(
    () => (product.product_media ?? []).filter((m) => m.kind === "spin_frame"),
    [product.product_media],
  );
  const fallbackFrames: SpinFrameItem[] = useMemo(
    () =>
      buildOrderedGallerySlides(product, "", locale).map((s) => ({
        id: s.id,
        entry: s.entry,
        url: s.url,
        alt: s.alt,
      })),
    [product, locale],
  );

  return (
    <Modal open={open} onClose={onClose} title={name} closeLabel={tCommon("close")}>
      <Spin360Viewer
        product={product}
        spinFrames={spinFrames}
        fallbackFrames={fallbackFrames}
        locale={locale}
        active={open}
      />
    </Modal>
  );
}
