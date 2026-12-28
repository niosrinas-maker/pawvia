import { getCategoryVariantSchema } from "@/lib/variants";
import type { ProductCategory } from "@/types/db";
import {
  buildAutoVariantSku,
  deriveProductSlug,
  FIELD_LENGTH_CAPS,
  isValidProductSlug,
  normalizeBooleanValue,
  normalizeCategoryValue,
  normalizeDecimalNumber,
  normalizePetTypesValue,
  normalizeStringListValue,
  normalizeVariantRecord,
  sanitizePlainText,
  type ImportIssue,
  type NormalizedVariant,
} from "@/lib/product-import/normalize";

export interface PartialProductJsonImport {
  presentKeys: Set<string>;
  fields: {
    slug?: string;
    name_en?: string;
    name_ar?: string;
    description_en?: string;
    description_ar?: string;
    category?: ProductCategory;
    pet_types?: Array<"dog" | "cat" | "bird" | "small_pet">;
    price_kwd?: number;
    sale_price_kwd?: number | null;
    key_spec_en?: string | null;
    key_spec_ar?: string | null;
    highlights_en?: string[];
    highlights_ar?: string[];
    materials_en?: string | null;
    materials_ar?: string | null;
    care_en?: string | null;
    care_ar?: string | null;
    express_eligible?: boolean;
    is_subscribable?: boolean;
    subscription_discount_percent?: number | null;
    bundle_spotlight?: boolean;
    tags?: string[];
    variants?: NormalizedVariant[];
  };
  warnings: ImportIssue[];
  errors: ImportIssue[];
}

const SUPPORTED_PRODUCT_KEYS = new Set([
  "slug",
  "name_en",
  "name_ar",
  "description_en",
  "description_ar",
  "category",
  "pet_types",
  "pet_type",
  "price_kwd",
  "sale_price_kwd",
  "key_spec_en",
  "key_spec_ar",
  "highlights_en",
  "highlights_ar",
  "materials_en",
  "materials_ar",
  "care_en",
  "care_ar",
  "express_eligible",
  "is_subscribable",
  "subscription_discount_percent",
  "bundle_spotlight",
  "tags",
  "variants",
]);

const SUPPORTED_VARIANT_KEYS = new Set([
  "size",
  "variant_size",
  "dimension_label",
  "length_cm",
  "width_cm",
  "height_cm",
  "color_name",
  "color_name_en",
  "color_name_ar",
  "color_hex",
  "sku",
  "stock_qty",
  "price_kwd",
  "sale_price_kwd",
  "variant_price_kwd",
  "variant_sale_price_kwd",
]);

export const PRODUCT_IMPORT_TEMPLATE_JSON = JSON.stringify(
  {
    slug: "cozy-ribbed-pet-sweater",
    name_en: "Cozy Ribbed Winter Sweater",
    name_ar: "كنزة شتوية مضلعة مريحة",
    category: "clothing",
    pet_types: ["dog", "cat"],
    price_kwd: 4.9,
    sale_price_kwd: 4.2,
    key_spec_en: "Soft breathable knit",
    key_spec_ar: "حياكة ناعمة مريحة",
    description_en:
      "Warm ribbed winter knitwear designed for indoor AC rooms and cool evenings across Kuwait.",
    description_ar:
      "كنزة شتوية مضلعة دافئة مناسبة لأجواء المكيفات وليالي الشتاء اللطيفة في الكويت.",
    highlights_en: [
      "Gentle stretchy neck opening",
      "Breathable anti-pill acrylic yarn",
    ],
    highlights_ar: [
      "فتحة رقبة مرنة لارتداء مريح",
      "خيوط ناعمة تسمح بالتهوية",
    ],
    materials_en: "Soft-spun acrylic knit blend",
    materials_ar: "مزيج أكريليك محبوك ناعم",
    care_en: "Hand wash cold and dry flat.",
    care_ar: "يُغسل يدوياً بماء بارد ويُجفف مفروداً.",
    express_eligible: true,
    is_subscribable: false,
    bundle_spotlight: true,
    tags: ["winter", "knitwear"],
    variants: [
      {
        size: "S",
        color_name_en: "Cream",
        color_hex: "#FAF6F0",
        stock_qty: 8,
      },
      {
        size: "M",
        color_name_en: "Rose",
        color_hex: "#D89AA5",
        stock_qty: 6,
      },
    ],
  },
  null,
  2,
);

export const PRODUCT_IMPORT_AI_PROMPT = `Convert the supplier product details below into ONE valid JSON object for Pawvia Kuwait.

CRITICAL RULES:
1. Output ONLY raw valid JSON (no prose or explanations).
2. Write natural Kuwait-friendly Arabic (Modern Standard Arabic, retail tone). Follow Pawvia's Arabic glossary:
   - Never use these banned terms: "حمّالة صدر", "قلنسوة", "مربي الحيوانات الأليفة", "تعليقة بصمة", "أعشاش" (for bird perches).
   - Instead use: "هارنس (حزام صدري)" for harness, "قبعة" for hood, "أصحاب الحيوانات الأليفة" for pet parents, "ميدالية بصمة الكف" for paw charm.
3. NEVER invent materials, measurements, certifications, medical/veterinary claims, or stock numbers. If a fact is not in the supplier text, OMIT that key instead of guessing.
4. Keep descriptions factual, warm, and non-medical. Cap key_spec_en and key_spec_ar to 24 characters max.
5. Currency is Kuwaiti Dinar (KWD) with up to 3 decimals. Categories: clothing | collars_leashes | toys | bowls_feeders | beds_grooming | accessories. Pet types: dog | cat | bird | small_pet.

SCHEMA:
{
  "slug": "lowercase-hyphen-slug",
  "name_en": "...",
  "name_ar": "...",
  "category": "clothing",
  "pet_types": ["dog", "cat"],
  "price_kwd": 4.500,
  "sale_price_kwd": null,
  "key_spec_en": "<= 24 chars",
  "key_spec_ar": "<= 24 chars",
  "description_en": "...",
  "description_ar": "...",
  "highlights_en": ["...", "..."],
  "highlights_ar": ["...", "..."],
  "materials_en": "...",
  "materials_ar": "...",
  "care_en": "...",
  "care_ar": "...",
  "express_eligible": false,
  "is_subscribable": false,
  "subscription_discount_percent": null,
  "bundle_spotlight": false,
  "tags": ["..."],
  "variants": [
    {
      "size": "S",
      "dimension_label": null,
      "length_cm": null,
      "width_cm": null,
      "height_cm": null,
      "color_name_en": "Black",
      "color_hex": "#1B1B1B",
      "sku": "",
      "stock_qty": 0,
      "price_kwd": null,
      "sale_price_kwd": null
    }
  ]
}

SUPPLIER TEXT:
`;

/**
 * Strips BOM, markdown code fences, curly smart quotes, and trailing commas
 * outside JSON string values before JSON.parse().
 */
export function stripTrailingCommasOutsideStrings(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ",") {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j]!)) {
        j += 1;
      }
      if (input[j] === "}" || input[j] === "]") {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

export function cleanJsonPasteInput(raw: string): string {
  let text = raw.replace(/^\uFEFF/, "").trim();

  // Strip ```json ... ``` or ``` ... ``` fences
  const fenceMatch = text.match(/^```(?:json|JSON)?\s*\r?\n?([\s\S]*?)\r?\n?```$/);
  if (fenceMatch && fenceMatch[1] !== undefined) {
    text = fenceMatch[1].trim();
  }

  try {
    JSON.parse(text);
    return text;
  } catch {
    // Normalize smart quotes & trailing commas
    const replacedSmart = text
      .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
      .replace(/[\u2018\u2019]/g, "'");
    return stripTrailingCommasOutsideStrings(replacedSmart);
  }
}

export interface EditorAutoFillState {
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  category: ProductCategory;
  petTypes: Array<"dog" | "cat" | "bird" | "small_pet">;
  priceStr: string;
  salePriceStr: string;
  keySpecEn: string;
  keySpecAr: string;
  highlightsRows: Array<{ en: string; ar: string }>;
  materialsEn: string;
  materialsAr: string;
  careEn: string;
  careAr: string;
  expressEligible: boolean;
  isSubscribable: boolean;
  subscriptionDiscountStr: string;
  bundleSpotlight: boolean;
  tagsText: string;
  variants: Array<{
    id?: string;
    size: string;
    dimension_label?: string | null;
    length_cm?: number | null;
    width_cm?: number | null;
    height_cm?: number | null;
    color_name: string;
    color_hex: string;
    stock_qty: number;
    price_kwd?: number | null;
    sale_price_kwd?: number | null;
    image_media_id?: string | null;
    sku: string;
    low_stock_threshold: number;
  }>;
}

export interface AutoFillApplyResult {
  next: EditorAutoFillState;
  filledFieldsCount: number;
  appliedVariantsCount: number;
}

export function mergeImportedVariants(
  existing: EditorAutoFillState["variants"],
  incoming: NormalizedVariant[],
  mode: "replace" | "merge",
): EditorAutoFillState["variants"] {
  if (mode === "replace") {
    return incoming.map((v) => ({
      size: v.size,
      dimension_label: v.dimension_label,
      length_cm: v.length_cm,
      width_cm: v.width_cm,
      height_cm: v.height_cm,
      color_name: v.color_name,
      color_hex: v.color_hex,
      stock_qty: v.stock_qty,
      price_kwd: v.price_kwd,
      sale_price_kwd: v.sale_price_kwd,
      image_media_id: null,
      sku: v.sku,
      low_stock_threshold: v.low_stock_threshold,
    }));
  }

  const merged = [...existing];
  for (const v of incoming) {
    const skuKey = v.sku.trim().toLowerCase();
    const tupleMatch = (row: EditorAutoFillState["variants"][number]) =>
      row.size.trim().toLowerCase() === v.size.trim().toLowerCase() &&
      row.color_name.trim().toLowerCase() === v.color_name.trim().toLowerCase() &&
      (row.dimension_label ?? "").trim().toLowerCase() ===
        (v.dimension_label ?? "").trim().toLowerCase();

    const idx = merged.findIndex(
      (row) => (skuKey && row.sku.trim().toLowerCase() === skuKey) || tupleMatch(row),
    );

    if (idx >= 0) {
      const prev = merged[idx]!;
      merged[idx] = {
        ...prev,
        size: v.size,
        dimension_label: v.dimension_label ?? prev.dimension_label ?? null,
        length_cm: v.length_cm ?? prev.length_cm ?? null,
        width_cm: v.width_cm ?? prev.width_cm ?? null,
        height_cm: v.height_cm ?? prev.height_cm ?? null,
        color_name: v.color_name,
        color_hex: v.color_hex,
        stock_qty: v.stock_qty,
        price_kwd: v.price_kwd ?? prev.price_kwd ?? null,
        sale_price_kwd: v.sale_price_kwd ?? prev.sale_price_kwd ?? null,
        sku: prev.sku || v.sku,
      };
    } else {
      merged.push({
        size: v.size,
        dimension_label: v.dimension_label,
        length_cm: v.length_cm,
        width_cm: v.width_cm,
        height_cm: v.height_cm,
        color_name: v.color_name,
        color_hex: v.color_hex,
        stock_qty: v.stock_qty,
        price_kwd: v.price_kwd,
        sale_price_kwd: v.sale_price_kwd,
        image_media_id: null,
        sku: v.sku,
        low_stock_threshold: v.low_stock_threshold,
      });
    }
  }
  return merged;
}

/**
 * Applies validated JSON auto-fill onto form state.
 * - On /new: overwrite = true, variantMode = 'replace'.
 * - On /[id]: overwrite = false by default (fills only empty fields) and variantMode = 'merge'
 *   (never deletes existing variants). Never alters photos, animation_config, model_3d_url, or is_active.
 */
export function applyAutoFillToEditorState(
  current: EditorAutoFillState,
  parsed: PartialProductJsonImport,
  options: { editorMode: "create" | "edit"; overwriteExisting: boolean },
): AutoFillApplyResult {
  const { presentKeys, fields } = parsed;
  const overwrite = options.editorMode === "create" ? true : options.overwriteExisting;
  const next: EditorAutoFillState = {
    ...current,
    petTypes: [...current.petTypes],
    highlightsRows: [...current.highlightsRows],
    variants: [...current.variants],
  };

  let filledFieldsCount = 0;

  const canFillString = (existingVal: string) => overwrite || existingVal.trim() === "";

  if (presentKeys.has("name_en") && fields.name_en !== undefined && canFillString(current.nameEn)) {
    next.nameEn = fields.name_en;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("name_ar") && fields.name_ar !== undefined && canFillString(current.nameAr)) {
    next.nameAr = fields.name_ar;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("slug") && fields.slug !== undefined && canFillString(current.slug)) {
    next.slug = fields.slug;
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("description_en") &&
    fields.description_en !== undefined &&
    canFillString(current.descriptionEn)
  ) {
    next.descriptionEn = fields.description_en;
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("description_ar") &&
    fields.description_ar !== undefined &&
    canFillString(current.descriptionAr)
  ) {
    next.descriptionAr = fields.description_ar;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("category") && fields.category !== undefined && overwrite) {
    next.category = fields.category;
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("pet_types") &&
    fields.pet_types !== undefined &&
    (overwrite || current.petTypes.length === 0)
  ) {
    next.petTypes = fields.pet_types;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("price_kwd") && fields.price_kwd !== undefined && canFillString(current.priceStr)) {
    next.priceStr = fields.price_kwd.toFixed(3);
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("sale_price_kwd") &&
    fields.sale_price_kwd !== undefined &&
    canFillString(current.salePriceStr)
  ) {
    next.salePriceStr = fields.sale_price_kwd !== null ? fields.sale_price_kwd.toFixed(3) : "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("key_spec_en") && fields.key_spec_en !== undefined && canFillString(current.keySpecEn)) {
    next.keySpecEn = fields.key_spec_en ?? "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("key_spec_ar") && fields.key_spec_ar !== undefined && canFillString(current.keySpecAr)) {
    next.keySpecAr = fields.key_spec_ar ?? "";
    filledFieldsCount += 1;
  }
  if (
    (presentKeys.has("highlights_en") || presentKeys.has("highlights_ar")) &&
    (overwrite || current.highlightsRows.length === 0)
  ) {
    const enList =
      presentKeys.has("highlights_en") && fields.highlights_en
        ? fields.highlights_en
        : current.highlightsRows.map((r) => r.en);
    const arList =
      presentKeys.has("highlights_ar") && fields.highlights_ar
        ? fields.highlights_ar
        : current.highlightsRows.map((r) => r.ar);
    const len = Math.max(enList.length, arList.length);
    next.highlightsRows = Array.from({ length: len }, (_, i) => ({
      en: enList[i] ?? "",
      ar: arList[i] ?? "",
    }));
    if (presentKeys.has("highlights_en")) filledFieldsCount += 1;
    if (presentKeys.has("highlights_ar")) filledFieldsCount += 1;
  }
  if (
    presentKeys.has("materials_en") &&
    fields.materials_en !== undefined &&
    canFillString(current.materialsEn)
  ) {
    next.materialsEn = fields.materials_en ?? "";
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("materials_ar") &&
    fields.materials_ar !== undefined &&
    canFillString(current.materialsAr)
  ) {
    next.materialsAr = fields.materials_ar ?? "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("care_en") && fields.care_en !== undefined && canFillString(current.careEn)) {
    next.careEn = fields.care_en ?? "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("care_ar") && fields.care_ar !== undefined && canFillString(current.careAr)) {
    next.careAr = fields.care_ar ?? "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("express_eligible") && fields.express_eligible !== undefined && overwrite) {
    next.expressEligible = fields.express_eligible;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("is_subscribable") && fields.is_subscribable !== undefined && overwrite) {
    next.isSubscribable = fields.is_subscribable;
    filledFieldsCount += 1;
  }
  if (
    presentKeys.has("subscription_discount_percent") &&
    fields.subscription_discount_percent !== undefined &&
    canFillString(current.subscriptionDiscountStr)
  ) {
    next.subscriptionDiscountStr =
      fields.subscription_discount_percent !== null
        ? String(fields.subscription_discount_percent)
        : "";
    filledFieldsCount += 1;
  }
  if (presentKeys.has("bundle_spotlight") && fields.bundle_spotlight !== undefined && overwrite) {
    next.bundleSpotlight = fields.bundle_spotlight;
    filledFieldsCount += 1;
  }
  if (presentKeys.has("tags") && fields.tags !== undefined && canFillString(current.tagsText)) {
    next.tagsText = fields.tags.join(", ");
    filledFieldsCount += 1;
  }

  let appliedVariantsCount = 0;
  if (presentKeys.has("variants") && fields.variants && fields.variants.length > 0) {
    next.variants = mergeImportedVariants(
      current.variants,
      fields.variants,
      options.editorMode === "create" ? "replace" : "merge",
    );
    appliedVariantsCount = fields.variants.length;
  }

  return {
    next,
    filledFieldsCount,
    appliedVariantsCount,
  };
}

export function parseProductAutoFillJson(
  rawText: string,
  fallbackContext: {
    currentCategory: ProductCategory;
    currentSlug: string;
    currentNameEn: string;
    currentPriceKwd: number | null;
  },
): PartialProductJsonImport {
  const warnings: ImportIssue[] = [];
  const errors: ImportIssue[] = [];
  const presentKeys = new Set<string>();
  const fields: PartialProductJsonImport["fields"] = {};

  if (!rawText.trim()) {
    return {
      presentKeys,
      fields,
      warnings,
      errors: [{ path: "root", message: "Paste JSON content before applying." }],
    };
  }

  const cleaned = cleanJsonPasteInput(rawText);
  let parsedObj: unknown;
  try {
    parsedObj = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax.";
    return {
      presentKeys,
      fields,
      warnings,
      errors: [{ path: "root", message: `Invalid JSON: ${msg}` }],
    };
  }

  if (!parsedObj || typeof parsedObj !== "object" || Array.isArray(parsedObj)) {
    return {
      presentKeys,
      fields,
      warnings,
      errors: [{ path: "root", message: "JSON root must be a single product object {...}." }],
    };
  }

  const obj = parsedObj as Record<string, unknown>;

  for (const key of Object.keys(obj)) {
    if (!SUPPORTED_PRODUCT_KEYS.has(key)) {
      warnings.push({
        path: key,
        message: `Unknown key "${key}" was ignored.`,
      });
    }
  }

  if ("name_en" in obj && obj.name_en !== undefined) {
    presentKeys.add("name_en");
    const val = sanitizePlainText(obj.name_en, {
      maxLength: FIELD_LENGTH_CAPS.name,
      path: "name_en",
      warnings,
    });
    if (!val || val.length < 2) {
      errors.push({ path: "name_en", message: "name_en must be at least 2 characters." });
    } else {
      fields.name_en = val;
    }
  }

  if ("name_ar" in obj && obj.name_ar !== undefined) {
    presentKeys.add("name_ar");
    const val = sanitizePlainText(obj.name_ar, {
      maxLength: FIELD_LENGTH_CAPS.name,
      path: "name_ar",
      warnings,
    });
    if (!val || val.length < 2) {
      errors.push({ path: "name_ar", message: "name_ar must be at least 2 characters." });
    } else {
      fields.name_ar = val;
    }
  }

  if ("slug" in obj && obj.slug !== undefined) {
    presentKeys.add("slug");
    const derived = deriveProductSlug(
      obj.slug,
      fields.name_en ?? fallbackContext.currentNameEn,
    );
    if (!isValidProductSlug(derived)) {
      errors.push({
        path: "slug",
        message: "slug must match ^[a-z0-9]+(-[a-z0-9]+)*$ (lowercase letters, digits, hyphens).",
      });
    } else {
      fields.slug = derived;
    }
  }

  if ("description_en" in obj && obj.description_en !== undefined) {
    presentKeys.add("description_en");
    fields.description_en = sanitizePlainText(obj.description_en, {
      maxLength: FIELD_LENGTH_CAPS.description,
      path: "description_en",
      warnings,
    });
  }

  if ("description_ar" in obj && obj.description_ar !== undefined) {
    presentKeys.add("description_ar");
    fields.description_ar = sanitizePlainText(obj.description_ar, {
      maxLength: FIELD_LENGTH_CAPS.description,
      path: "description_ar",
      warnings,
    });
  }

  let effectiveCategory = fallbackContext.currentCategory;
  if ("category" in obj && obj.category !== undefined) {
    presentKeys.add("category");
    const catRes = normalizeCategoryValue(obj.category);
    if (catRes.error || !catRes.value) {
      errors.push({ path: "category", message: catRes.error ?? "Invalid category." });
    } else {
      fields.category = catRes.value;
      effectiveCategory = catRes.value;
    }
  }

  if ("pet_types" in obj || "pet_type" in obj) {
    const rawPets = obj.pet_types !== undefined ? obj.pet_types : obj.pet_type;
    if (rawPets !== undefined) {
      presentKeys.add("pet_types");
      const petsRes = normalizePetTypesValue(rawPets);
      if (petsRes.error || petsRes.value.length === 0) {
        errors.push({
          path: "pet_types",
          message: petsRes.error ?? "Invalid pet_types.",
        });
      } else {
        fields.pet_types = petsRes.value;
      }
    }
  }

  let effectivePrice = fallbackContext.currentPriceKwd;
  if ("price_kwd" in obj && obj.price_kwd !== undefined && obj.price_kwd !== "") {
    presentKeys.add("price_kwd");
    const pRes = normalizeDecimalNumber(obj.price_kwd, {
      roundDecimals: 3,
      allowNull: false,
      fieldLabel: "price_kwd",
    });
    if (pRes.error || pRes.value === null) {
      errors.push({ path: "price_kwd", message: pRes.error ?? "Invalid price_kwd." });
    } else {
      fields.price_kwd = pRes.value;
      effectivePrice = pRes.value;
    }
  }

  if ("sale_price_kwd" in obj && obj.sale_price_kwd !== undefined) {
    presentKeys.add("sale_price_kwd");
    if (obj.sale_price_kwd === null || obj.sale_price_kwd === "") {
      fields.sale_price_kwd = null;
    } else {
      const sRes = normalizeDecimalNumber(obj.sale_price_kwd, {
        roundDecimals: 3,
        fieldLabel: "sale_price_kwd",
      });
      if (sRes.error) {
        errors.push({ path: "sale_price_kwd", message: sRes.error });
      } else if (
        sRes.value !== null &&
        effectivePrice !== null &&
        sRes.value >= effectivePrice
      ) {
        errors.push({
          path: "sale_price_kwd",
          message: `sale_price_kwd (${sRes.value.toFixed(3)}) must be lower than price_kwd (${effectivePrice.toFixed(3)}).`,
        });
      } else {
        fields.sale_price_kwd = sRes.value;
      }
    }
  }

  if ("key_spec_en" in obj && obj.key_spec_en !== undefined) {
    presentKeys.add("key_spec_en");
    const val = sanitizePlainText(obj.key_spec_en, {
      maxLength: FIELD_LENGTH_CAPS.keySpec,
      path: "key_spec_en",
      warnings,
    });
    fields.key_spec_en = val || null;
  }

  if ("key_spec_ar" in obj && obj.key_spec_ar !== undefined) {
    presentKeys.add("key_spec_ar");
    const val = sanitizePlainText(obj.key_spec_ar, {
      maxLength: FIELD_LENGTH_CAPS.keySpec,
      path: "key_spec_ar",
      warnings,
    });
    fields.key_spec_ar = val || null;
  }

  if ("highlights_en" in obj && obj.highlights_en !== undefined) {
    presentKeys.add("highlights_en");
    fields.highlights_en = normalizeStringListValue(obj.highlights_en, {
      path: "highlights_en",
      maxItems: FIELD_LENGTH_CAPS.maxHighlights,
      maxItemLength: FIELD_LENGTH_CAPS.highlight,
      warnings,
    });
  }

  if ("highlights_ar" in obj && obj.highlights_ar !== undefined) {
    presentKeys.add("highlights_ar");
    fields.highlights_ar = normalizeStringListValue(obj.highlights_ar, {
      path: "highlights_ar",
      maxItems: FIELD_LENGTH_CAPS.maxHighlights,
      maxItemLength: FIELD_LENGTH_CAPS.highlight,
      warnings,
    });
  }

  if ("materials_en" in obj && obj.materials_en !== undefined) {
    presentKeys.add("materials_en");
    const val = sanitizePlainText(obj.materials_en, {
      maxLength: FIELD_LENGTH_CAPS.shortText,
      path: "materials_en",
      warnings,
    });
    fields.materials_en = val || null;
  }

  if ("materials_ar" in obj && obj.materials_ar !== undefined) {
    presentKeys.add("materials_ar");
    const val = sanitizePlainText(obj.materials_ar, {
      maxLength: FIELD_LENGTH_CAPS.shortText,
      path: "materials_ar",
      warnings,
    });
    fields.materials_ar = val || null;
  }

  if ("care_en" in obj && obj.care_en !== undefined) {
    presentKeys.add("care_en");
    const val = sanitizePlainText(obj.care_en, {
      maxLength: FIELD_LENGTH_CAPS.shortText,
      path: "care_en",
      warnings,
    });
    fields.care_en = val || null;
  }

  if ("care_ar" in obj && obj.care_ar !== undefined) {
    presentKeys.add("care_ar");
    const val = sanitizePlainText(obj.care_ar, {
      maxLength: FIELD_LENGTH_CAPS.shortText,
      path: "care_ar",
      warnings,
    });
    fields.care_ar = val || null;
  }

  if ("express_eligible" in obj && obj.express_eligible !== undefined) {
    presentKeys.add("express_eligible");
    const res = normalizeBooleanValue(obj.express_eligible, false);
    if (res.error) {
      errors.push({ path: "express_eligible", message: res.error });
    } else {
      fields.express_eligible = res.value;
    }
  }

  if ("is_subscribable" in obj && obj.is_subscribable !== undefined) {
    presentKeys.add("is_subscribable");
    const res = normalizeBooleanValue(obj.is_subscribable, false);
    if (res.error) {
      errors.push({ path: "is_subscribable", message: res.error });
    } else {
      fields.is_subscribable = res.value;
    }
  }

  if ("subscription_discount_percent" in obj && obj.subscription_discount_percent !== undefined) {
    presentKeys.add("subscription_discount_percent");
    if (obj.subscription_discount_percent === null || obj.subscription_discount_percent === "") {
      fields.subscription_discount_percent = null;
    } else {
      const res = normalizeDecimalNumber(obj.subscription_discount_percent, {
        roundDecimals: 1,
        fieldLabel: "subscription_discount_percent",
      });
      if (res.error) {
        errors.push({ path: "subscription_discount_percent", message: res.error });
      } else if (res.value !== null && res.value > 30) {
        errors.push({
          path: "subscription_discount_percent",
          message: "subscription_discount_percent must be <= 30.",
        });
      } else {
        fields.subscription_discount_percent = res.value;
      }
    }
  }

  if ("bundle_spotlight" in obj && obj.bundle_spotlight !== undefined) {
    presentKeys.add("bundle_spotlight");
    const res = normalizeBooleanValue(obj.bundle_spotlight, false);
    if (res.error) {
      errors.push({ path: "bundle_spotlight", message: res.error });
    } else {
      fields.bundle_spotlight = res.value;
    }
  }

  if ("tags" in obj && obj.tags !== undefined) {
    presentKeys.add("tags");
    fields.tags = normalizeStringListValue(obj.tags, {
      path: "tags",
      maxItems: 20,
      maxItemLength: 40,
      warnings,
    });
  }

  if ("variants" in obj && obj.variants !== undefined) {
    presentKeys.add("variants");
    if (!Array.isArray(obj.variants)) {
      errors.push({ path: "variants", message: "variants must be an array." });
    } else {
      const effectiveSlug =
        fields.slug ?? fallbackContext.currentSlug ?? deriveProductSlug("", fields.name_en ?? "");
      const parsedVariants: NormalizedVariant[] = [];
      const seenSkus = new Set<string>();

      obj.variants.forEach((rawVariant, idx) => {
        if (!rawVariant || typeof rawVariant !== "object" || Array.isArray(rawVariant)) {
          errors.push({ path: `variants[${idx}]`, message: "Variant item must be an object." });
          return;
        }
        const vObj = rawVariant as Record<string, unknown>;
        for (const vk of Object.keys(vObj)) {
          if (!SUPPORTED_VARIANT_KEYS.has(vk)) {
            warnings.push({
              path: `variants[${idx}].${vk}`,
              message: `Unknown variant key "${vk}" was ignored.`,
            });
          }
        }

        const vRes = normalizeVariantRecord(vObj, {
          productSlug: effectiveSlug || getCategoryVariantSchema(effectiveCategory).defaultOption,
          category: effectiveCategory,
          productPriceKwd: effectivePrice,
          pathPrefix: `variants[${idx}]`,
        });

        warnings.push(...vRes.warnings);
        errors.push(...vRes.errors);

        if (vRes.value) {
          let finalSku = vRes.value.sku;
          if (!vObj.sku && seenSkus.has(finalSku)) {
            finalSku = buildAutoVariantSku(
              effectiveSlug || "item",
              `${vRes.value.dimension_label || vRes.value.size}-${idx + 1}`,
              vRes.value.color_name,
            );
          }
          if (seenSkus.has(finalSku)) {
            errors.push({
              path: `variants[${idx}].sku`,
              message: `Duplicate SKU "${finalSku}" within pasted JSON.`,
            });
          } else {
            seenSkus.add(finalSku);
            parsedVariants.push({ ...vRes.value, sku: finalSku });
          }
        }
      });

      fields.variants = parsedVariants;
    }
  }

  return {
    presentKeys,
    fields,
    warnings,
    errors,
  };
}
