import { formatDimensionsPair, type DimensionUnit } from "@/lib/format/dimensions";
import {
  recommendPetSize,
  type GarmentType,
  type SizeGuideSpecies,
  type SizeRecommendationResult,
} from "@/lib/size-guide";
import type {
  BreedRow,
  ProductSize,
  ProductSizeChart,
  ProductVariantRow,
  ProductWithVariants,
} from "@/types/db";

export interface PetSizeFinderInput {
  species: SizeGuideSpecies;
  breed?: BreedRow | null;
  neckCm?: number | null;
  chestCm?: number | null;
  backLengthCm?: number | null;
  weightKg?: number | null;
  garmentType?: GarmentType;
  productSizeChart?: ProductSizeChart | null;
  variants?: ProductVariantRow[];
  bedClearanceCm?: number;
  unit?: DimensionUnit;
  locale?: string;
}

export type PetSizeFinderResult =
  | {
      status: "incomplete";
    }
  | {
      status: "bed_match";
      recommendedVariant: ProductVariantRow;
      dimensionPrimary: string;
      dimensionSecondary: string | null;
      requiredLengthCm: number;
      bedClearanceCm: number;
      source: "measurements" | "weight" | "breed";
      targetLabel: string;
    }
  | {
      status: "bed_exceeds";
      requiredLengthCm: number;
      bedClearanceCm: number;
      source: "measurements" | "weight" | "breed";
    }
  | {
      status: "apparel_match";
      recommendation: SizeRecommendationResult;
      source: "measurements" | "weight" | "breed";
      betweenSizes: boolean;
    }
  | {
      status: "apparel_exceeds";
      recommendation: SizeRecommendationResult;
      source: "measurements" | "weight" | "breed";
    };

function hasPositiveNumber(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * Pure recommendation engine powering <PetSizeFinder /> across:
 * 1) Explicit cm measurements (highest priority)
 * 2) Weight in kg (overrides breed typicals)
 * 3) Selected breed typical adult averages (lowest priority; flags estimate)
 * Supports both apparel sizing (product_size_chart -> generic fallback)
 * and bed/mat length matching (pet length + bedClearanceCm <= variant.length_cm).
 */
export function findBestPetSize(input: PetSizeFinderInput): PetSizeFinderResult {
  const {
    species,
    breed,
    neckCm,
    chestCm,
    backLengthCm,
    weightKg,
    garmentType = "standard",
    productSizeChart,
    variants = [],
    bedClearanceCm = 15,
    unit = "in",
    locale = "en",
  } = input;

  const hasExplicitMeasurements =
    hasPositiveNumber(neckCm) || hasPositiveNumber(chestCm) || hasPositiveNumber(backLengthCm);
  const hasExplicitWeight = hasPositiveNumber(weightKg);

  if (!hasExplicitMeasurements && !hasExplicitWeight && !breed) {
    return { status: "incomplete" };
  }

  const source: "measurements" | "weight" | "breed" = hasExplicitMeasurements
    ? "measurements"
    : hasExplicitWeight
      ? "weight"
      : "breed";

  // Check if product carries dimensional bed/mat variants
  const dimensionVariants = variants.filter(
    (v) => typeof v.length_cm === "number" && Number.isFinite(v.length_cm) && v.length_cm > 0,
  );

  if (dimensionVariants.length > 0) {
    let petLengthCm = 0;
    if (hasPositiveNumber(backLengthCm)) {
      petLengthCm = backLengthCm * 1.5;
    } else if (hasExplicitWeight && weightKg) {
      petLengthCm = Math.max(35, Math.min(110, 32 + weightKg * 2.1));
    } else if (breed) {
      petLengthCm = breed.length_cm_typical;
    } else if (hasPositiveNumber(chestCm)) {
      petLengthCm = Math.max(35, chestCm * 1.15);
    }

    const requiredLengthCm = Math.round((petLengthCm + bedClearanceCm) * 10) / 10;
    const sorted = [...dimensionVariants].sort(
      (a, b) => (a.length_cm ?? 0) - (b.length_cm ?? 0),
    );
    const inStockFit = sorted.find(
      (v) => (v.length_cm ?? 0) >= requiredLengthCm && v.stock_qty > 0,
    );
    const anyFit = inStockFit ?? sorted.find((v) => (v.length_cm ?? 0) >= requiredLengthCm);

    if (!anyFit) {
      return {
        status: "bed_exceeds",
        requiredLengthCm,
        bedClearanceCm,
        source,
      };
    }

    const fmt = formatDimensionsPair({
      lengthCm: anyFit.length_cm,
      widthCm: anyFit.width_cm,
      heightCm: anyFit.height_cm,
      dimensionLabel: anyFit.dimension_label,
      unit,
      locale,
    });

    const targetLabel = breed
      ? locale === "ar"
        ? breed.name_ar
        : breed.name_en
      : species === "cat"
        ? locale === "ar"
          ? "القط"
          : "Cat"
        : locale === "ar"
          ? "الكلب"
          : "Dog";

    return {
      status: "bed_match",
      recommendedVariant: anyFit,
      dimensionPrimary: fmt.primary || anyFit.size,
      dimensionSecondary: fmt.secondary,
      requiredLengthCm,
      bedClearanceCm,
      source,
      targetLabel,
    };
  }

  // Apparel size resolution
  const effectiveNeck =
    source === "measurements"
      ? neckCm
      : source === "breed" && breed
        ? breed.neck_cm_typical
        : undefined;
  const effectiveChest =
    source === "measurements"
      ? chestCm
      : source === "breed" && breed
        ? breed.chest_cm_typical
        : undefined;
  const effectiveBack =
    source === "measurements"
      ? backLengthCm
      : source === "breed" && breed
        ? breed.back_cm_typical
        : undefined;
  const effectiveWeight =
    source === "weight"
      ? weightKg
      : source === "breed" && breed
        ? (breed.weight_kg_min + breed.weight_kg_max) / 2
        : undefined;

  const rec = recommendPetSize({
    species,
    neckCm: effectiveNeck,
    chestCm: effectiveChest,
    backLengthCm: effectiveBack,
    weightKg: effectiveWeight,
    garmentType,
    productSizeChart,
  });

  if (rec.status === "exceeds_xl") {
    return {
      status: "apparel_exceeds",
      recommendation: rec,
      source,
    };
  }

  if (rec.status === "ok" && rec.recommendedSize) {
    return {
      status: "apparel_match",
      recommendation: rec,
      source,
      betweenSizes: rec.disagreed || rec.betweenSizesUpsizeSuggested || garmentType === "plush_coat",
    };
  }

  return { status: "incomplete" };
}

export function doesProductFitParam(
  product: ProductWithVariants,
  fitsParam: string,
): boolean {
  const normalized = fitsParam.trim().toLowerCase();
  if (!normalized) return true;
  return (product.product_variants ?? []).some((v) => {
    if (v.stock_qty <= 0) return false;
    return (
      v.size.toLowerCase() === normalized ||
      (v.dimension_label ?? "").toLowerCase() === normalized
    );
  });
}

export function normalizeApparelSizeOrNull(raw: string): ProductSize | null {
  const upper = raw.trim().toUpperCase();
  if (upper === "XS" || upper === "S" || upper === "M" || upper === "L" || upper === "XL") {
    return upper;
  }
  return null;
}
