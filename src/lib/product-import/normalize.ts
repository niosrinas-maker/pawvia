import { getCategoryVariantSchema } from "@/lib/variants";
import { PRODUCT_CATEGORY_VALUES } from "@/lib/admin/schemas";
import type { PetType, ProductCategory } from "@/types/db";

export interface ImportIssue {
  path: string;
  message: string;
  row?: number;
}

export interface NormalizedVariant {
  size: string;
  dimension_label: string | null;
  length_cm: number | null;
  width_cm: number | null;
  height_cm: number | null;
  color_name: string;
  color_hex: string;
  sku: string;
  stock_qty: number;
  price_kwd: number | null;
  sale_price_kwd: number | null;
  low_stock_threshold: number;
}

export interface NormalizedProductImport {
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  category: ProductCategory;
  pet_types: PetType[];
  price_kwd: number;
  sale_price_kwd: number | null;
  sku: string;
  photo_prefix: string | null;
  key_spec_en: string | null;
  key_spec_ar: string | null;
  highlights_en: string[];
  highlights_ar: string[];
  materials_en: string | null;
  materials_ar: string | null;
  care_en: string | null;
  care_ar: string | null;
  express_eligible: boolean;
  is_subscribable: boolean;
  subscription_discount_percent: number | null;
  bundle_spotlight: boolean;
  tags: string[];
  variants: NormalizedVariant[];
}

export interface NormalizedVariantResult {
  value: NormalizedVariant | null;
  warnings: ImportIssue[];
  errors: ImportIssue[];
}

export interface NormalizedProductResult {
  value: NormalizedProductImport | null;
  warnings: ImportIssue[];
  errors: ImportIssue[];
  presentKeys: Set<string>;
}

export const FIELD_LENGTH_CAPS = {
  name: 120,
  shortText: 280,
  keySpec: 24,
  description: 4000,
  highlight: 140,
  maxHighlights: 8,
  size: 40,
} as const;

const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CONTROL_AND_ZW_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF\u2060]/g;
const HTML_TAG_REGEX = /<\/?[a-zA-Z][^>]*>/g;
const SCIENTIFIC_NOTATION_RE = /^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i;
const FLOAT_DOT_ZERO_RE = /^\d+\.0+$/;

export const SPREADSHEET_PLAIN_TEXT_ERROR = "Format this column as Plain text in Google Sheets";

/**
 * Protects exported CSV cells against formula injection in Excel/Google Sheets.
 */
export function escapeCsvFormulaCell(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).replace(/\r\n/g, "\n").replace(CONTROL_AND_ZW_REGEX, "");
  if (/^\s*[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Strips leading apostrophe added for CSV formula-injection defense (`'=`, `'+`, `'-`, `'@`).
 */
export function stripCsvFormulaPrefix(text: string): string {
  return text.replace(/^'([=+\-@])/, "$1");
}

/**
 * Strictly parses identifier columns (SKU, barcode, photo_prefix) as strings and rejects
 * spreadsheet float/scientific-notation corruption (e.g. `8.7127E+12` or `123456.0`).
 */
export function validateIdentifierString(raw: unknown): {
  value: string | null;
  error?: string;
} {
  if (raw === null || raw === undefined) return { value: null };
  const cleaned = stripCsvFormulaPrefix(
    String(raw).replace(CONTROL_AND_ZW_REGEX, "").trim(),
  ).trim();
  if (!cleaned) return { value: null };
  if (SCIENTIFIC_NOTATION_RE.test(cleaned) || FLOAT_DOT_ZERO_RE.test(cleaned)) {
    return { value: null, error: SPREADSHEET_PLAIN_TEXT_ERROR };
  }
  return { value: cleaned };
}

const CATEGORY_ALIASES: Record<string, ProductCategory> = {
  clothing: "clothing",
  "clothing & winter wear": "clothing",
  "clothing and winter wear": "clothing",
  winter: "clothing",
  "winter wear": "clothing",
  apparel: "clothing",
  sweaters: "clothing",
  coats: "clothing",
  collars_leashes: "collars_leashes",
  "collars-leashes": "collars_leashes",
  "collars & leashes": "collars_leashes",
  "collars and leashes": "collars_leashes",
  collars: "collars_leashes",
  leashes: "collars_leashes",
  harnesses: "collars_leashes",
  toys: "toys",
  "pet toys": "toys",
  bowls_feeders: "bowls_feeders",
  "bowls-feeders": "bowls_feeders",
  "bowls & feeders": "bowls_feeders",
  "bowls and feeders": "bowls_feeders",
  bowls: "bowls_feeders",
  feeders: "bowls_feeders",
  beds_grooming: "beds_grooming",
  "beds-grooming": "beds_grooming",
  "beds & grooming": "beds_grooming",
  "beds and grooming": "beds_grooming",
  beds: "beds_grooming",
  grooming: "beds_grooming",
  accessories: "accessories",
  "more accessories": "accessories",
};

const PET_TYPE_ALIASES: Record<string, PetType> = {
  dog: "dog",
  dogs: "dog",
  canine: "dog",
  puppy: "dog",
  "كلب": "dog",
  "الكلاب": "dog",
  cat: "cat",
  cats: "cat",
  feline: "cat",
  kitten: "cat",
  "قط": "cat",
  "قطط": "cat",
  "القطط": "cat",
  bird: "bird",
  birds: "bird",
  "طائر": "bird",
  "طيور": "bird",
  "الطيور": "bird",
  small_pet: "small_pet",
  "small-pet": "small_pet",
  small_pets: "small_pet",
  "small-pets": "small_pet",
  "small pet": "small_pet",
  "small pets": "small_pet",
  rabbit: "small_pet",
  hamster: "small_pet",
  "حيوانات صغيرة": "small_pet",
};

/**
 * Strips BOM, control & zero-width characters, trims whitespace,
 * removes HTML tags (plain-text only policy), and enforces optional max length.
 */
export function sanitizePlainText(
  raw: unknown,
  options?: { maxLength?: number; path?: string; warnings?: ImportIssue[]; row?: number },
): string {
  if (raw === null || raw === undefined) return "";
  let text = stripCsvFormulaPrefix(
    String(raw)
      .replace(/\r\n/g, "\n")
      .replace(CONTROL_AND_ZW_REGEX, "")
      .trim(),
  ).trim();

  if (HTML_TAG_REGEX.test(text)) {
    text = text.replace(HTML_TAG_REGEX, " ").replace(/[ \t]{2,}/g, " ").trim();
    if (options?.warnings && options.path) {
      options.warnings.push({
        path: options.path,
        message: "HTML markup was stripped (plain text only).",
        ...(options.row !== undefined ? { row: options.row } : {}),
      });
    }
  }

  if (options?.maxLength && text.length > options.maxLength) {
    text = text.slice(0, options.maxLength).trim();
    if (options.warnings && options.path) {
      options.warnings.push({
        path: options.path,
        message: `Truncated to ${options.maxLength} characters.`,
        ...(options.row !== undefined ? { row: options.row } : {}),
      });
    }
  }

  return text;
}

export function deriveProductSlug(rawSlug: unknown, fallbackNameEn: string): string {
  const candidate = sanitizePlainText(rawSlug);
  if (candidate) {
    return candidate.toLowerCase();
  }
  return fallbackNameEn
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function isValidProductSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 120 && SLUG_REGEX.test(slug);
}

export function normalizeCategoryValue(raw: unknown): { value: ProductCategory | null; error?: string } {
  const text = sanitizePlainText(raw).toLowerCase().replace(/\s+/g, " ");
  if (!text) {
    return { value: null, error: "Category is required." };
  }
  if ((PRODUCT_CATEGORY_VALUES as readonly string[]).includes(text)) {
    return { value: text as ProductCategory };
  }
  const underscored = text.replace(/[-\s]+/g, "_");
  if ((PRODUCT_CATEGORY_VALUES as readonly string[]).includes(underscored)) {
    return { value: underscored as ProductCategory };
  }
  const mapped = CATEGORY_ALIASES[text] ?? CATEGORY_ALIASES[underscored];
  if (mapped) {
    return { value: mapped };
  }
  return {
    value: null,
    error: `Unknown category "${text}". Expected one of: ${PRODUCT_CATEGORY_VALUES.join(", ")}.`,
  };
}

export function normalizePetTypesValue(
  raw: unknown,
): { value: PetType[]; error?: string } {
  let parts: string[] = [];
  if (Array.isArray(raw)) {
    parts = raw.map((item) => sanitizePlainText(item)).filter(Boolean);
  } else if (typeof raw === "string") {
    const cleaned = sanitizePlainText(raw);
    if (cleaned) {
      parts = cleaned
        .split(/[|,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  } else if (raw !== null && raw !== undefined) {
    return { value: [], error: "pet_types must be an array or pipe/comma-separated string." };
  }

  if (parts.length === 0) {
    return { value: [], error: "At least one pet type (dog, cat, bird, small_pet) is required." };
  }

  const out: PetType[] = [];
  for (const part of parts) {
    const key = part.toLowerCase().replace(/\s+/g, " ");
    const mapped = PET_TYPE_ALIASES[key] ?? PET_TYPE_ALIASES[key.replace(/[-\s]+/g, "_")];
    if (!mapped) {
      return {
        value: [],
        error: `Unknown pet type "${part}". Expected dog, cat, bird, or small_pet.`,
      };
    }
    if (!out.includes(mapped)) {
      out.push(mapped);
    }
  }

  return { value: out };
}

export function normalizeBooleanValue(
  raw: unknown,
  defaultValue = false,
): { value: boolean; provided: boolean; error?: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { value: defaultValue, provided: false };
  }
  if (typeof raw === "boolean") {
    return { value: raw, provided: true };
  }
  if (typeof raw === "number") {
    if (raw === 1) return { value: true, provided: true };
    if (raw === 0) return { value: false, provided: true };
  }
  const text = sanitizePlainText(raw).toLowerCase();
  if (!text) return { value: defaultValue, provided: false };
  if (["true", "yes", "y", "1", "نعم"].includes(text)) {
    return { value: true, provided: true };
  }
  if (["false", "no", "n", "0", "لا"].includes(text)) {
    return { value: false, provided: true };
  }
  return {
    value: defaultValue,
    provided: true,
    error: `Invalid boolean value "${text}". Use true/false, yes/no, or 1/0.`,
  };
}

export function normalizeDecimalNumber(
  raw: unknown,
  options?: { roundDecimals?: number; allowNull?: boolean; fieldLabel?: string },
): { value: number | null; provided: boolean; error?: string } {
  const allowNull = options?.allowNull ?? true;
  const label = options?.fieldLabel ?? "Number";

  if (raw === undefined || raw === null || raw === "") {
    return { value: null, provided: false };
  }

  let num: number;
  if (typeof raw === "number") {
    num = raw;
  } else {
    let cleaned = sanitizePlainText(raw)
      .replace(/KWD/gi, "")
      .replace(/د\.ك/g, "")
      .replace(/[^\d.,+-]/g, "")
      .trim();

    if (!cleaned) {
      return {
        value: null,
        provided: allowNull ? false : true,
        ...(allowNull ? {} : { error: `${label} is required.` }),
      };
    }

    // Handle European / Kuwaiti comma decimal ("4,500") vs thousands comma ("1,234.500")
    if (cleaned.includes(",") && !cleaned.includes(".")) {
      cleaned = cleaned.replace(",", ".");
    } else if (cleaned.includes(",") && cleaned.includes(".")) {
      cleaned = cleaned.replace(/,/g, "");
    }

    num = Number(cleaned);
  }

  if (!Number.isFinite(num) || num < 0) {
    return {
      value: null,
      provided: true,
      error: `${label} must be a non-negative number.`,
    };
  }

  if (typeof options?.roundDecimals === "number") {
    const factor = 10 ** options.roundDecimals;
    num = Math.round(num * factor) / factor;
  }

  return { value: num, provided: true };
}

export function normalizeStockInteger(
  raw: unknown,
  defaultValue = 0,
): { value: number; provided: boolean; error?: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { value: defaultValue, provided: false };
  }
  const numCheck = normalizeDecimalNumber(raw, { fieldLabel: "Stock quantity" });
  if (numCheck.error || numCheck.value === null) {
    return { value: defaultValue, provided: true, error: numCheck.error ?? "Invalid stock quantity." };
  }
  if (!Number.isInteger(numCheck.value) || numCheck.value < 0) {
    return {
      value: defaultValue,
      provided: true,
      error: "Stock quantity must be an integer >= 0.",
    };
  }
  return { value: numCheck.value, provided: true };
}

export function normalizeHexColorValue(
  raw: unknown,
): { value: string | null; provided: boolean; error?: string } {
  const cleaned = sanitizePlainText(raw);
  if (!cleaned) {
    return { value: null, provided: false };
  }
  const matchShort = cleaned.match(/^#?([0-9a-fA-F]{3})$/);
  if (matchShort && matchShort[1]) {
    const [r, g, b] = matchShort[1].split("");
    return { value: `#${r}${r}${g}${g}${b}${b}`.toUpperCase(), provided: true };
  }
  const matchFull = cleaned.match(/^#?([0-9a-fA-F]{6})$/);
  if (matchFull && matchFull[1]) {
    return { value: `#${matchFull[1]}`.toUpperCase(), provided: true };
  }
  return {
    value: null,
    provided: true,
    error: `Invalid hex color "${cleaned}". Expected #RGB or #RRGGBB.`,
  };
}

export function normalizeStringListValue(
  raw: unknown,
  options: {
    path: string;
    maxItems?: number;
    maxItemLength?: number;
    warnings?: ImportIssue[];
    row?: number;
  },
): string[] {
  const maxItems = options.maxItems ?? 50;
  let items: string[] = [];

  if (Array.isArray(raw)) {
    items = raw
      .map((entry) =>
        sanitizePlainText(entry, {
          maxLength: options.maxItemLength,
          path: options.path,
          warnings: options.warnings,
          row: options.row,
        }),
      )
      .filter(Boolean);
  } else if (typeof raw === "string") {
    const stripped = sanitizePlainText(raw);
    if (stripped) {
      items = stripped
        .split("|")
        .map((entry) =>
          sanitizePlainText(entry, {
            maxLength: options.maxItemLength,
            path: options.path,
            warnings: options.warnings,
            row: options.row,
          }),
        )
        .filter(Boolean);
    }
  }

  if (items.length > maxItems) {
    options.warnings?.push({
      path: options.path,
      message: `Truncated list from ${items.length} to max ${maxItems} items.`,
      ...(options.row !== undefined ? { row: options.row } : {}),
    });
    return items.slice(0, maxItems);
  }

  return items;
}

export function validateSizeForCategory(
  rawSize: unknown,
  category: ProductCategory,
): { value: string | null; error?: string } {
  const schema = getCategoryVariantSchema(category);
  const cleaned = sanitizePlainText(rawSize, { maxLength: FIELD_LENGTH_CAPS.size });
  const effective = cleaned || schema.defaultOption;

  const presetMatch = schema.presetOptions.find(
    (opt) => opt.toLowerCase() === effective.toLowerCase(),
  );
  if (presetMatch) {
    return { value: presetMatch };
  }

  if (!schema.allowCustomOption) {
    return {
      value: null,
      error: `Invalid size "${effective}" for clothing. Allowed: ${schema.presetOptions.join(", ")}.`,
    };
  }

  return { value: effective };
}

export function buildAutoVariantSku(
  productSlug: string,
  sizeOrDimension: string,
  colorKeySource: string,
): string {
  const toCode = (val: string, fallback: string) =>
    val
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || fallback;

  const slugPart = toCode(productSlug, "PROD");
  const sizePart = toCode(sizeOrDimension, "STD");
  const colorPart = toCode(colorKeySource, "CLR");
  return `${slugPart}-${sizePart}-${colorPart}`.slice(0, 64);
}

export function normalizeVariantRecord(
  raw: Record<string, unknown>,
  context: {
    productSlug: string;
    category: ProductCategory;
    productPriceKwd: number | null;
    row?: number;
    pathPrefix: string;
  },
): NormalizedVariantResult {
  const warnings: ImportIssue[] = [];
  const errors: ImportIssue[] = [];
  const addIssue = (list: ImportIssue[], field: string, message: string) => {
    list.push({
      path: `${context.pathPrefix}.${field}`,
      message,
      ...(context.row !== undefined ? { row: context.row } : {}),
    });
  };

  const sizeInput = raw.variant_size ?? raw.size;
  const sizeRes = validateSizeForCategory(sizeInput, context.category);
  if (sizeRes.error || !sizeRes.value) {
    addIssue(errors, "size", sizeRes.error ?? "Invalid variant size.");
  }

  const dimensionLabelRaw = sanitizePlainText(raw.dimension_label, {
    maxLength: FIELD_LENGTH_CAPS.size,
    path: `${context.pathPrefix}.dimension_label`,
    warnings,
    row: context.row,
  });
  const dimensionLabel = dimensionLabelRaw || null;

  const lengthCheck = normalizeDecimalNumber(raw.length_cm, {
    roundDecimals: 1,
    fieldLabel: "length_cm",
  });
  if (lengthCheck.error) addIssue(errors, "length_cm", lengthCheck.error);
  const widthCheck = normalizeDecimalNumber(raw.width_cm, {
    roundDecimals: 1,
    fieldLabel: "width_cm",
  });
  if (widthCheck.error) addIssue(errors, "width_cm", widthCheck.error);
  const heightCheck = normalizeDecimalNumber(raw.height_cm, {
    roundDecimals: 1,
    fieldLabel: "height_cm",
  });
  if (heightCheck.error) addIssue(errors, "height_cm", heightCheck.error);

  const colorEn = sanitizePlainText(raw.color_name_en, {
    maxLength: FIELD_LENGTH_CAPS.shortText,
    path: `${context.pathPrefix}.color_name_en`,
    warnings,
    row: context.row,
  });
  const colorAr = sanitizePlainText(raw.color_name_ar, {
    maxLength: FIELD_LENGTH_CAPS.shortText,
    path: `${context.pathPrefix}.color_name_ar`,
    warnings,
    row: context.row,
  });
  const colorDirect = sanitizePlainText(raw.color_name, {
    maxLength: FIELD_LENGTH_CAPS.shortText,
    path: `${context.pathPrefix}.color_name`,
    warnings,
    row: context.row,
  });

  if (colorAr) {
    addIssue(
      warnings,
      "color_name_ar",
      "product_variants stores a single color_name column; color_name_ar is not stored separately (storefront localizes common colors automatically).",
    );
  }

  const colorName = colorEn || colorDirect || colorAr || "Default";

  const hexRes = normalizeHexColorValue(raw.color_hex);
  if (hexRes.error) {
    addIssue(errors, "color_hex", hexRes.error);
  }
  const colorHex = hexRes.value ?? "#3B2318";

  const stockRes = normalizeStockInteger(raw.stock_qty, 0);
  if (stockRes.error) {
    addIssue(errors, "stock_qty", stockRes.error);
  }

  const vPriceRes = normalizeDecimalNumber(raw.variant_price_kwd ?? raw.price_kwd, {
    roundDecimals: 3,
    fieldLabel: "Variant price_kwd",
  });
  if (vPriceRes.error) addIssue(errors, "price_kwd", vPriceRes.error);

  const vSaleRes = normalizeDecimalNumber(raw.variant_sale_price_kwd ?? raw.sale_price_kwd, {
    roundDecimals: 3,
    fieldLabel: "Variant sale_price_kwd",
  });
  if (vSaleRes.error) addIssue(errors, "sale_price_kwd", vSaleRes.error);

  const effectiveBase = vPriceRes.value ?? context.productPriceKwd;
  if (
    vSaleRes.value !== null &&
    effectiveBase !== null &&
    vSaleRes.value >= effectiveBase
  ) {
    addIssue(
      errors,
      "sale_price_kwd",
      `Variant sale price (${vSaleRes.value.toFixed(3)}) must be lower than price (${effectiveBase.toFixed(3)}).`,
    );
  }

  const skuCheck = validateIdentifierString(raw.sku);
  if (skuCheck.error) {
    addIssue(errors, "sku", skuCheck.error);
  }
  const barcodeCheck = validateIdentifierString(raw.barcode);
  if (barcodeCheck.error) {
    addIssue(errors, "barcode", barcodeCheck.error);
  }
  if (barcodeCheck.value) {
    addIssue(
      warnings,
      "barcode",
      "product_variants has no separate barcode column; barcode value mapped/retained via sku.",
    );
  }

  const lowStockRes = normalizeStockInteger(raw.low_stock_threshold, 3);
  if (lowStockRes.error) {
    addIssue(errors, "low_stock_threshold", lowStockRes.error);
  }

  const skuInput = skuCheck.value ?? barcodeCheck.value ?? "";
  const autoColorKey = colorName !== "Default" ? colorName : colorHex.replace("#", "");
  const sku = skuInput
    ? skuInput.toUpperCase().replace(/\s+/g, "-")
    : buildAutoVariantSku(
        context.productSlug || "product",
        dimensionLabel || sizeRes.value || "STD",
        autoColorKey,
      );

  if (!skuCheck.error && sku.length < 2) {
    addIssue(errors, "sku", "Variant SKU must be at least 2 characters.");
  }

  if (errors.length > 0 || !sizeRes.value) {
    return { value: null, warnings, errors };
  }

  return {
    value: {
      size: sizeRes.value,
      dimension_label: dimensionLabel,
      length_cm: lengthCheck.value,
      width_cm: widthCheck.value,
      height_cm: heightCheck.value,
      color_name: colorName,
      color_hex: colorHex,
      sku,
      stock_qty: stockRes.value,
      price_kwd: vPriceRes.value,
      sale_price_kwd: vSaleRes.value,
      low_stock_threshold: lowStockRes.value,
    },
    warnings,
    errors,
  };
}
