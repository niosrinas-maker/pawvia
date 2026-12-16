export type DimensionUnit = "in" | "cm";

export const CM_PER_INCH = 2.54;

export function cmToInches(cm: number): number {
  if (!Number.isFinite(cm) || cm <= 0) return 0;
  return Math.round((cm / CM_PER_INCH) * 10) / 10;
}

export function inchesToCm(inches: number): number {
  if (!Number.isFinite(inches) || inches <= 0) return 0;
  return Math.round(inches * CM_PER_INCH * 10) / 10;
}

export function formatDimensionsPair(params: {
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  dimensionLabel?: string | null;
  unit: DimensionUnit;
  locale: string;
}): { primary: string; secondary: string | null } {
  const { lengthCm, widthCm, heightCm, dimensionLabel, unit, locale } = params;
  const isArabic = locale === "ar";
  const l = typeof lengthCm === "number" && lengthCm > 0 ? lengthCm : null;
  const w = typeof widthCm === "number" && widthCm > 0 ? widthCm : null;
  const h = typeof heightCm === "number" && heightCm > 0 ? heightCm : null;

  if (!l && !w) {
    return {
      primary: dimensionLabel?.trim() ?? "",
      secondary: null,
    };
  }

  const formatVal = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const cmParts = [l, w, h].filter((n): n is number => n !== null).map((n) => formatVal(n));
  const cmStr = isArabic
    ? `${cmParts.join(" × ")} سم`
    : `${l ? `${formatVal(l)}L` : ""}${w ? ` x ${formatVal(w)}W` : ""}${h ? ` x ${formatVal(h)}H` : ""} cm`.trim();

  const inParts = [l, w, h]
    .filter((n): n is number => n !== null)
    .map((n) => formatVal(cmToInches(n)));
  const inStr = isArabic
    ? `${inParts.join(" × ")} إنش`
    : `${l ? `${formatVal(cmToInches(l))}L` : ""}${w ? ` x ${formatVal(cmToInches(w))}W` : ""}${h ? ` x ${formatVal(cmToInches(h))}H` : ""} in`.trim();

  if (unit === "in") {
    return { primary: dimensionLabel?.trim() || inStr, secondary: cmStr };
  }
  return { primary: cmStr, secondary: dimensionLabel?.trim() || inStr };
}
