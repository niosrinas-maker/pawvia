import type { ProductSize, ProductSizeChart } from "@/types/db";

export type SizeGuideSpecies = "dog" | "cat";
export type GarmentType = "knitwear" | "plush_coat" | "standard";
export type SizeDimension = "neck" | "chest" | "back" | "weight";

export interface SizeChartRow {
  size: ProductSize;
  maxNeckCm: number;
  maxChestCm: number;
  maxBackLengthCm: number;
  maxWeightKg: number;
}

/**
 * PLACEHOLDER SIZE TABLES — replace with actual supplier measurements before launch.
 * Values represent maximum pet measurements (cm / kg) fitting each size.
 */
export const SIZE_GUIDE_TABLES: Record<SizeGuideSpecies, SizeChartRow[]> = {
  dog: [
    { size: "XS", maxNeckCm: 24, maxChestCm: 33, maxBackLengthCm: 22, maxWeightKg: 2.0 },
    { size: "S", maxNeckCm: 28, maxChestCm: 39, maxBackLengthCm: 27, maxWeightKg: 3.5 },
    { size: "M", maxNeckCm: 32, maxChestCm: 45, maxBackLengthCm: 32, maxWeightKg: 5.5 },
    { size: "L", maxNeckCm: 36, maxChestCm: 51, maxBackLengthCm: 37, maxWeightKg: 8.0 },
    { size: "XL", maxNeckCm: 40, maxChestCm: 57, maxBackLengthCm: 42, maxWeightKg: 11.0 },
  ],
  cat: [
    { size: "XS", maxNeckCm: 20, maxChestCm: 28, maxBackLengthCm: 20, maxWeightKg: 2.5 },
    { size: "S", maxNeckCm: 23, maxChestCm: 33, maxBackLengthCm: 24, maxWeightKg: 3.5 },
    { size: "M", maxNeckCm: 26, maxChestCm: 38, maxBackLengthCm: 28, maxWeightKg: 4.5 },
    { size: "L", maxNeckCm: 29, maxChestCm: 43, maxBackLengthCm: 32, maxWeightKg: 6.0 },
    { size: "XL", maxNeckCm: 32, maxChestCm: 48, maxBackLengthCm: 36, maxWeightKg: 8.0 },
  ],
};

export interface SizeCalculatorInput {
  species: SizeGuideSpecies;
  neckCm?: number | null;
  chestCm?: number | null;
  backLengthCm?: number | null;
  weightKg?: number | null;
  garmentType?: GarmentType;
  productSizeChart?: ProductSizeChart | null;
}

export interface ResolvedSizeChart {
  rows: SizeChartRow[];
  isProductSpecific: boolean;
}

const SIZE_ORDER: ProductSize[] = ["XS", "S", "M", "L", "XL"];

export function resolveEffectiveSizeChart(
  species: SizeGuideSpecies,
  productSizeChart?: ProductSizeChart | null,
): ResolvedSizeChart {
  const genericTable = SIZE_GUIDE_TABLES[species];
  if (!productSizeChart) {
    return { rows: genericTable, isProductSpecific: false };
  }

  const productRows: SizeChartRow[] = [];
  for (const size of SIZE_ORDER) {
    const entry = productSizeChart[size];
    if (!entry) continue;
    const neck =
      typeof entry.neck_cm === "number" && Number.isFinite(entry.neck_cm) && entry.neck_cm > 0
        ? entry.neck_cm
        : 0;
    const chest =
      typeof entry.chest_cm === "number" && Number.isFinite(entry.chest_cm) && entry.chest_cm > 0
        ? entry.chest_cm
        : 0;
    const back =
      typeof entry.back_length_cm === "number" &&
      Number.isFinite(entry.back_length_cm) &&
      entry.back_length_cm > 0
        ? entry.back_length_cm
        : 0;

    if (neck > 0 || chest > 0 || back > 0) {
      const genericMatch = genericTable.find((r) => r.size === size);
      productRows.push({
        size,
        maxNeckCm: neck,
        maxChestCm: chest,
        maxBackLengthCm: back,
        maxWeightKg: genericMatch?.maxWeightKg ?? 0,
      });
    }
  }

  if (productRows.length === 0) {
    return { rows: genericTable, isProductSpecific: false };
  }

  return { rows: productRows, isProductSpecific: true };
}

export type SizeRecommendationConfidence = "high" | "medium" | "weight_only";

export interface SizeRecommendationResult {
  status: "ok" | "exceeds_xl" | "incomplete";
  recommendedSize: ProductSize | null;
  confidence: SizeRecommendationConfidence | null;
  disagreed: boolean;
  limitingDimension: SizeDimension | null;
  smallestMatchedSize: ProductSize | null;
  exceededDimensions: SizeDimension[];
  fabricNoteKey: "knitwear" | "plush_coat" | "standard";
  betweenSizesUpsizeSuggested: boolean;
}

function findFittingSizeIndex(
  table: SizeChartRow[],
  value: number,
  getter: (row: SizeChartRow) => number,
): number {
  for (let i = 0; i < table.length; i++) {
    const row = table[i];
    const upper = row ? getter(row) : 0;
    if (row && upper > 0 && value <= upper) {
      return i;
    }
  }
  return -1; // Exceeds XL
}

function isNearUpperBound(value: number, upperBound: number): boolean {
  return upperBound > 0 && value >= upperBound * 0.94 && value <= upperBound;
}

export function recommendPetSize(input: SizeCalculatorInput): SizeRecommendationResult {
  const { rows: table } = resolveEffectiveSizeChart(input.species, input.productSizeChart);
  const garmentType = input.garmentType ?? "standard";

  const dims: Array<{ key: SizeDimension; value: number; getter: (row: SizeChartRow) => number }> =
    [];

  const hasChartDim = (getter: (row: SizeChartRow) => number) =>
    table.some((row) => getter(row) > 0);

  if (
    typeof input.neckCm === "number" &&
    Number.isFinite(input.neckCm) &&
    input.neckCm > 0 &&
    hasChartDim((r) => r.maxNeckCm)
  ) {
    dims.push({ key: "neck", value: input.neckCm, getter: (r) => r.maxNeckCm });
  }
  if (
    typeof input.chestCm === "number" &&
    Number.isFinite(input.chestCm) &&
    input.chestCm > 0 &&
    hasChartDim((r) => r.maxChestCm)
  ) {
    dims.push({ key: "chest", value: input.chestCm, getter: (r) => r.maxChestCm });
  }
  if (
    typeof input.backLengthCm === "number" &&
    Number.isFinite(input.backLengthCm) &&
    input.backLengthCm > 0 &&
    hasChartDim((r) => r.maxBackLengthCm)
  ) {
    dims.push({ key: "back", value: input.backLengthCm, getter: (r) => r.maxBackLengthCm });
  }
  if (
    typeof input.weightKg === "number" &&
    Number.isFinite(input.weightKg) &&
    input.weightKg > 0 &&
    hasChartDim((r) => r.maxWeightKg)
  ) {
    dims.push({ key: "weight", value: input.weightKg, getter: (r) => r.maxWeightKg });
  }

  if (dims.length === 0) {
    return {
      status: "incomplete",
      recommendedSize: null,
      confidence: null,
      disagreed: false,
      limitingDimension: null,
      smallestMatchedSize: null,
      exceededDimensions: [],
      fabricNoteKey: garmentType,
      betweenSizesUpsizeSuggested: false,
    };
  }

  // If only weight is given, use weight; if tape measurements exist, prioritize them unless weight exceeds XL
  const tapeDims = dims.filter((d) => d.key !== "weight");
  const activeDims = tapeDims.length > 0 ? tapeDims : dims;

  const exceededDimensions: SizeDimension[] = [];
  let maxIndex = -1;
  let minIndex = Number.POSITIVE_INFINITY;
  let limitingDimension: SizeDimension | null = null;

  for (const dim of activeDims) {
    const idx = findFittingSizeIndex(table, dim.value, dim.getter);
    if (idx === -1) {
      exceededDimensions.push(dim.key);
    } else {
      if (idx > maxIndex) {
        maxIndex = idx;
        limitingDimension = dim.key;
      }
      if (idx < minIndex) {
        minIndex = idx;
      }
    }
  }

  if (exceededDimensions.length > 0) {
    return {
      status: "exceeds_xl",
      recommendedSize: null,
      confidence: null,
      disagreed: false,
      limitingDimension: exceededDimensions[0] ?? null,
      smallestMatchedSize: null,
      exceededDimensions,
      fabricNoteKey: garmentType,
      betweenSizesUpsizeSuggested: false,
    };
  }

  const disagreed = activeDims.length > 1 && maxIndex > minIndex;
  let finalIndex = maxIndex;

  // Plush coats do not stretch — size up if near upper bound of a size (below XL)
  const chosenRow = table[finalIndex];
  let betweenSizesUpsizeSuggested = false;
  if (chosenRow) {
    const nearUpper = activeDims.some((d) => isNearUpperBound(d.value, d.getter(chosenRow)));
    if (nearUpper && garmentType === "plush_coat" && finalIndex < SIZE_ORDER.length - 1) {
      finalIndex += 1;
      betweenSizesUpsizeSuggested = true;
    } else if (nearUpper) {
      betweenSizesUpsizeSuggested = true;
    }
  }

  const recommendedSize = table[finalIndex]?.size ?? "M";
  const smallestMatchedSize = table[minIndex]?.size ?? recommendedSize;

  const confidence: SizeRecommendationConfidence =
    tapeDims.length === 0
      ? "weight_only"
      : disagreed || tapeDims.length === 1
        ? "medium"
        : "high";

  return {
    status: "ok",
    recommendedSize,
    confidence,
    disagreed,
    limitingDimension,
    smallestMatchedSize,
    exceededDimensions: [],
    fabricNoteKey: garmentType,
    betweenSizesUpsizeSuggested,
  };
}
