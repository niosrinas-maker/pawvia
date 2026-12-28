import Papa from "papaparse";
import { IMPORT_MAX_CSV_ROWS, IMPORT_MAX_FILE_BYTES } from "@/lib/admin/schemas";
import { getCategoryVariantSchema } from "@/lib/variants";
import {
  deriveProductSlug,
  escapeCsvFormulaCell,
  FIELD_LENGTH_CAPS,
  isValidProductSlug,
  normalizeBooleanValue,
  normalizeCategoryValue,
  normalizeDecimalNumber,
  normalizeHexColorValue,
  normalizePetTypesValue,
  normalizeStockInteger,
  normalizeStringListValue,
  normalizeVariantRecord,
  sanitizePlainText,
  validateIdentifierString,
  type ImportIssue,
  type NormalizedProductImport,
  type NormalizedVariant,
} from "@/lib/product-import/normalize";
import type { ProductWithVariants } from "@/types/db";

export type BulkImportMode = "create_drafts" | "update_prices_stock" | "update_drafts_full";

export const BULK_CSV_HEADERS = [
  "slug",
  "name_en",
  "name_ar",
  "category",
  "pet_types",
  "price_kwd",
  "sale_price_kwd",
  "photo_prefix",
  "key_spec_en",
  "key_spec_ar",
  "description_en",
  "description_ar",
  "highlights_en",
  "highlights_ar",
  "materials_en",
  "materials_ar",
  "care_en",
  "care_ar",
  "express_eligible",
  "is_subscribable",
  "subscription_discount_percent",
  "variant_size",
  "dimension_label",
  "length_cm",
  "width_cm",
  "height_cm",
  "color_name_en",
  "color_name_ar",
  "color_hex",
  "sku",
  "barcode",
  "stock_qty",
  "low_stock_threshold",
  "variant_price_kwd",
  "variant_sale_price_kwd",
  "product_id",
  "variant_id",
  "is_active",
  "updated_at",
] as const;

export const BULK_CSV_HEADER_SET = new Set<string>(BULK_CSV_HEADERS);

export const PRODUCT_LEVEL_CSV_FIELDS = [
  "name_en",
  "name_ar",
  "category",
  "pet_types",
  "price_kwd",
  "sale_price_kwd",
  "photo_prefix",
  "key_spec_en",
  "key_spec_ar",
  "description_en",
  "description_ar",
  "highlights_en",
  "highlights_ar",
  "materials_en",
  "materials_ar",
  "care_en",
  "care_ar",
  "express_eligible",
  "is_subscribable",
  "subscription_discount_percent",
] as const;

export interface ParsedCsvUpdateVariantRow {
  rowNum: number;
  sku: string | null;
  size: string | null;
  dimension_label: string | null;
  color_hex: string | null;
  hasStockQty: boolean;
  stock_qty: number | null;
  hasLowStockThreshold: boolean;
  low_stock_threshold: number | null;
  hasPriceKwd: boolean;
  price_kwd: number | null;
  hasSalePriceKwd: boolean;
  sale_price_kwd: number | null;
  csvUpdatedAt: string | null;
}

export interface ParsedCsvProductGroup {
  slug: string;
  firstRow: number;
  rows: number[];
  product: NormalizedProductImport | null;
  variants: NormalizedVariant[];
  csvProductId: string | null;
  csvUpdatedAt: string | null;
  hasPriceKwdColumn: boolean;
  hasSalePriceKwdColumn: boolean;
  priceKwdInput: number | null;
  salePriceKwdInput: number | null;
  updateVariants: ParsedCsvUpdateVariantRow[];
  warnings: ImportIssue[];
  errors: ImportIssue[];
}

export interface ParsedCsvImportResult {
  totalRows: number;
  groups: ParsedCsvProductGroup[];
  warnings: ImportIssue[];
  errors: ImportIssue[];
  detectedDelimiter: string;
}

export function buildSampleProductCsv(): string {
  const sampleValues: Record<string, string> = {
    slug: "cozy-ribbed-pet-sweater",
    name_en: "Cozy Ribbed Winter Sweater",
    name_ar: "كنزة شتوية مضلعة مريحة",
    category: "clothing",
    pet_types: "dog|cat",
    price_kwd: "4.900",
    sale_price_kwd: "4.200",
    photo_prefix: "cozy-ribbed-pet-sweater",
    key_spec_en: "Soft breathable knit",
    key_spec_ar: "حياكة ناعمة مريحة",
    description_en: "Warm ribbed winter knitwear for Kuwait AC rooms and cool evenings.",
    description_ar: "كنزة شتوية مضلعة دافئة مناسبة لأجواء الكويت.",
    highlights_en: "Stretchy ribbed neck|Breathable soft yarn",
    highlights_ar: "ياقة مرنة مريحة|خيوط ناعمة للتهوية",
    materials_en: "Soft acrylic knit",
    materials_ar: "أكريليك محبوك ناعم",
    care_en: "Hand wash cold; dry flat",
    care_ar: "غسيل يدوي بارد وتجفيف مسطح",
    express_eligible: "true",
    is_subscribable: "false",
    variant_size: "S",
    color_name_en: "Cream",
    color_hex: "#FAF6F0",
    sku: "COZY-RIBBED-S-CREAM",
    stock_qty: "8",
    low_stock_threshold: "3",
  };

  const sampleHeaders = BULK_CSV_HEADERS.filter(
    (h) => h !== "product_id" && h !== "variant_id" && h !== "is_active" && h !== "updated_at",
  );
  const exampleRow = sampleHeaders.map((h) => sampleValues[h] ?? "");

  const csvBody = Papa.unparse(
    {
      fields: [...sampleHeaders],
      data: [exampleRow],
    },
    { quotes: true },
  );

  // Prefix UTF-8 BOM so Microsoft Excel preserves Arabic text cleanly
  return `\uFEFF${csvBody}\r\n`;
}

/**
 * Exports all catalog products and variants (1 row per variant, or 1 fallback row
 * for variant-less drafts) with formula-injection protection and UTF-8 BOM.
 */
export function buildCatalogExportCsv(products: ProductWithVariants[]): string {
  const rows: string[][] = [];

  for (const product of products) {
    const variants =
      product.product_variants && product.product_variants.length > 0
        ? product.product_variants
        : [null];

    for (const variant of variants) {
      const latestUpdated =
        variant?.updated_at && variant.updated_at > product.updated_at
          ? variant.updated_at
          : product.updated_at;

      const rowObj: Record<(typeof BULK_CSV_HEADERS)[number], string> = {
        slug: product.slug,
        name_en: product.name_en,
        name_ar: product.name_ar,
        category: product.category,
        pet_types: (product.pet_types ?? []).join("|"),
        price_kwd: Number(product.price_kwd).toFixed(3),
        sale_price_kwd:
          product.sale_price_kwd !== null && product.sale_price_kwd !== undefined
            ? Number(product.sale_price_kwd).toFixed(3)
            : "",
        photo_prefix: product.photo_prefix ?? "",
        key_spec_en: product.key_spec_en ?? "",
        key_spec_ar: product.key_spec_ar ?? "",
        description_en: product.description_en ?? "",
        description_ar: product.description_ar ?? "",
        highlights_en: (product.highlights_en ?? []).join("|"),
        highlights_ar: (product.highlights_ar ?? []).join("|"),
        materials_en: product.materials_en ?? "",
        materials_ar: product.materials_ar ?? "",
        care_en: product.care_en ?? "",
        care_ar: product.care_ar ?? "",
        express_eligible: String(Boolean(product.express_eligible)),
        is_subscribable: String(Boolean(product.is_subscribable)),
        subscription_discount_percent:
          product.subscription_discount_percent !== null &&
          product.subscription_discount_percent !== undefined
            ? String(product.subscription_discount_percent)
            : "",
        variant_size: variant?.size ?? "",
        dimension_label: variant?.dimension_label ?? "",
        length_cm:
          variant?.length_cm !== null && variant?.length_cm !== undefined
            ? String(variant.length_cm)
            : "",
        width_cm:
          variant?.width_cm !== null && variant?.width_cm !== undefined
            ? String(variant.width_cm)
            : "",
        height_cm:
          variant?.height_cm !== null && variant?.height_cm !== undefined
            ? String(variant.height_cm)
            : "",
        color_name_en: variant?.color_name ?? "",
        color_name_ar: "",
        color_hex: variant?.color_hex ?? "",
        sku: variant?.sku ?? product.sku,
        barcode: "",
        stock_qty: variant ? String(variant.stock_qty) : "0",
        low_stock_threshold: variant ? String(variant.low_stock_threshold) : "3",
        variant_price_kwd:
          variant?.price_kwd !== null && variant?.price_kwd !== undefined
            ? Number(variant.price_kwd).toFixed(3)
            : "",
        variant_sale_price_kwd:
          variant?.sale_price_kwd !== null && variant?.sale_price_kwd !== undefined
            ? Number(variant.sale_price_kwd).toFixed(3)
            : "",
        product_id: product.id,
        variant_id: variant?.id ?? "",
        is_active: String(Boolean(product.is_active)),
        updated_at: latestUpdated ?? "",
      };

      rows.push(BULK_CSV_HEADERS.map((col) => escapeCsvFormulaCell(rowObj[col])));
    }
  }

  const csvBody = Papa.unparse(
    {
      fields: [...BULK_CSV_HEADERS],
      data: rows,
    },
    { quotes: true },
  );

  return `\uFEFF${csvBody}\r\n`;
}

export function parseProductsCsv(
  rawText: string,
  options?: { maxBytes?: number; maxRows?: number; mode?: BulkImportMode },
): ParsedCsvImportResult {
  const maxBytes = options?.maxBytes ?? IMPORT_MAX_FILE_BYTES;
  const maxRows = options?.maxRows ?? IMPORT_MAX_CSV_ROWS;
  const mode: BulkImportMode = options?.mode ?? "create_drafts";
  const globalWarnings: ImportIssue[] = [];
  const globalErrors: ImportIssue[] = [];

  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > maxBytes) {
    return {
      totalRows: 0,
      groups: [],
      warnings: [],
      errors: [
        {
          path: "file",
          message: `CSV exceeds maximum size of 1 MB (${Math.round(byteSize / 1024)} KB).`,
        },
      ],
      detectedDelimiter: ",",
    };
  }

  const stripped = rawText.replace(/^\uFEFF/, "");
  if (!stripped.trim()) {
    return {
      totalRows: 0,
      groups: [],
      warnings: [],
      errors: [{ path: "file", message: "CSV file is empty." }],
      detectedDelimiter: ",",
    };
  }

  const parsed = Papa.parse<Record<string, unknown>>(stripped, {
    header: true,
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";"],
    transformHeader: (header) => sanitizePlainText(header).toLowerCase(),
  });

  if (parsed.errors && parsed.errors.length > 0) {
    for (const err of parsed.errors) {
      globalErrors.push({
        path: "csv",
        message: err.message,
        row: typeof err.row === "number" ? err.row + 2 : undefined,
      });
    }
  }

  const headers = parsed.meta.fields ?? [];
  for (const h of headers) {
    if (h && !BULK_CSV_HEADER_SET.has(h)) {
      globalWarnings.push({
        path: `header.${h}`,
        message: `Unrecognized CSV header "${h}" will be ignored.`,
      });
    }
  }

  const requiredCols =
    mode === "update_prices_stock"
      ? ["slug"]
      : ["name_en", "name_ar", "category", "pet_types", "price_kwd"];

  for (const requiredCol of requiredCols) {
    if (!headers.includes(requiredCol)) {
      globalErrors.push({
        path: `header.${requiredCol}`,
        message: `Missing required CSV column "${requiredCol}".`,
      });
    }
  }

  const dataRows = parsed.data ?? [];
  if (dataRows.length === 0) {
    globalErrors.push({ path: "file", message: "CSV contains headers but zero product rows." });
    return {
      totalRows: 0,
      groups: [],
      warnings: globalWarnings,
      errors: globalErrors,
      detectedDelimiter: parsed.meta.delimiter || ",",
    };
  }

  if (dataRows.length > maxRows) {
    globalErrors.push({
      path: "file",
      message: `CSV has ${dataRows.length} rows, exceeding the maximum of ${maxRows} rows per import.`,
    });
    return {
      totalRows: dataRows.length,
      groups: [],
      warnings: globalWarnings,
      errors: globalErrors,
      detectedDelimiter: parsed.meta.delimiter || ",",
    };
  }

  const hasPriceKwdHeader = headers.includes("price_kwd");
  const hasSalePriceKwdHeader = headers.includes("sale_price_kwd");
  const hasStockQtyHeader = headers.includes("stock_qty");
  const hasLowStockHeader = headers.includes("low_stock_threshold");
  const hasVarPriceHeader = headers.includes("variant_price_kwd");
  const hasVarSaleHeader = headers.includes("variant_sale_price_kwd");

  // Group rows by normalized slug
  type RawIndexedRow = { rowNum: number; data: Record<string, unknown> };
  const groupedMap = new Map<string, RawIndexedRow[]>();

  dataRows.forEach((rawRow, idx) => {
    const rowNum = idx + 2; // 1-based including header row
    const nameEn = sanitizePlainText(rawRow.name_en);
    const slug = deriveProductSlug(rawRow.slug, nameEn);
    const groupKey = slug || `__row_${rowNum}`;
    const existing = groupedMap.get(groupKey) ?? [];
    existing.push({ rowNum, data: rawRow });
    groupedMap.set(groupKey, existing);
  });

  const fileSeenSkus = new Map<string, number>();
  const groups: ParsedCsvProductGroup[] = [];

  for (const [groupKey, entries] of groupedMap.entries()) {
    const first = entries[0]!;
    const warnings: ImportIssue[] = [];
    const errors: ImportIssue[] = [];
    const rawFirst = first.data;

    const nameEn = sanitizePlainText(rawFirst.name_en, {
      maxLength: FIELD_LENGTH_CAPS.name,
      path: "name_en",
      warnings,
      row: first.rowNum,
    });
    const slug = deriveProductSlug(rawFirst.slug, nameEn);
    const csvProductId = sanitizePlainText(rawFirst.product_id) || null;
    const csvUpdatedAt = sanitizePlainText(rawFirst.updated_at) || null;

    if (!isValidProductSlug(slug)) {
      errors.push({
        path: "slug",
        message: `Invalid slug "${slug || groupKey}". Must match ^[a-z0-9]+(-[a-z0-9]+)*$.`,
        row: first.rowNum,
      });
    }

    // ------------------------------------------------------------------------
    // MODE: update_prices_stock (lightweight validation; allows live + drafts)
    // ------------------------------------------------------------------------
    if (mode === "update_prices_stock") {
      const priceRes = hasPriceKwdHeader
        ? normalizeDecimalNumber(rawFirst.price_kwd, {
            roundDecimals: 3,
            fieldLabel: "price_kwd",
          })
        : { value: null as number | null, provided: false, error: undefined as string | undefined };
      if (priceRes.error) {
        errors.push({ path: "price_kwd", message: priceRes.error, row: first.rowNum });
      }

      const saleRes = hasSalePriceKwdHeader
        ? normalizeDecimalNumber(rawFirst.sale_price_kwd, {
            roundDecimals: 3,
            fieldLabel: "sale_price_kwd",
          })
        : { value: null as number | null, provided: false, error: undefined as string | undefined };
      if (saleRes.error) {
        errors.push({ path: "sale_price_kwd", message: saleRes.error, row: first.rowNum });
      } else if (
        saleRes.value !== null &&
        priceRes.value !== null &&
        saleRes.value >= priceRes.value
      ) {
        errors.push({
          path: "sale_price_kwd",
          message: `sale_price_kwd (${saleRes.value.toFixed(3)}) must be lower than price_kwd (${priceRes.value.toFixed(3)}).`,
          row: first.rowNum,
        });
      }

      const updateVariants: ParsedCsvUpdateVariantRow[] = [];
      for (const entry of entries) {
        const skuRes = validateIdentifierString(entry.data.sku);
        if (skuRes.error) {
          errors.push({ path: "sku", message: skuRes.error, row: entry.rowNum });
        }
        const barcodeRes = validateIdentifierString(entry.data.barcode);
        if (barcodeRes.error) {
          errors.push({ path: "barcode", message: barcodeRes.error, row: entry.rowNum });
        }
        if (barcodeRes.value) {
          warnings.push({
            path: "barcode",
            row: entry.rowNum,
            message:
              "product_variants has no separate barcode column; barcode value mapped/retained via sku.",
          });
        }

        const effectiveSku = (skuRes.value ?? barcodeRes.value)?.toUpperCase().replace(/\s+/g, "-") || null;
        if (effectiveSku) {
          const seenAt = fileSeenSkus.get(effectiveSku);
          if (seenAt !== undefined) {
            errors.push({
              path: "sku",
              row: entry.rowNum,
              message: `Duplicate SKU "${effectiveSku}" (already listed at row ${seenAt}).`,
            });
          } else {
            fileSeenSkus.set(effectiveSku, entry.rowNum);
          }
        }

        const rawSize = sanitizePlainText(entry.data.variant_size ?? entry.data.size) || null;
        const rawDim = sanitizePlainText(entry.data.dimension_label) || null;
        const rawHex = sanitizePlainText(entry.data.color_hex);
        let parsedHex: string | null = null;
        if (rawHex) {
          const hexCheck = normalizeHexColorValue(rawHex);
          if (hexCheck.error) {
            errors.push({ path: "variant.color_hex", message: hexCheck.error, row: entry.rowNum });
          } else {
            parsedHex = hexCheck.value;
          }
        }

        const rawStockCell = sanitizePlainText(entry.data.stock_qty);
        const stockCheck = hasStockQtyHeader && rawStockCell !== ""
          ? normalizeStockInteger(entry.data.stock_qty, 0)
          : { value: null as number | null };
        if ("error" in stockCheck && stockCheck.error) {
          errors.push({ path: "variant.stock_qty", message: stockCheck.error, row: entry.rowNum });
        }

        const rawLowCell = sanitizePlainText(entry.data.low_stock_threshold);
        const lowCheck = hasLowStockHeader && rawLowCell !== ""
          ? normalizeStockInteger(entry.data.low_stock_threshold, 3)
          : { value: null as number | null };
        if ("error" in lowCheck && lowCheck.error) {
          errors.push({ path: "variant.low_stock_threshold", message: lowCheck.error, row: entry.rowNum });
        }

        const vPriceRes = hasVarPriceHeader
          ? normalizeDecimalNumber(entry.data.variant_price_kwd, {
              roundDecimals: 3,
              fieldLabel: "variant_price_kwd",
            })
          : { value: null as number | null, provided: false, error: undefined as string | undefined };
        if (vPriceRes.error) {
          errors.push({ path: "variant.price_kwd", message: vPriceRes.error, row: entry.rowNum });
        }

        const vSaleRes = hasVarSaleHeader
          ? normalizeDecimalNumber(entry.data.variant_sale_price_kwd, {
              roundDecimals: 3,
              fieldLabel: "variant_sale_price_kwd",
            })
          : { value: null as number | null, provided: false, error: undefined as string | undefined };
        if (vSaleRes.error) {
          errors.push({ path: "variant.sale_price_kwd", message: vSaleRes.error, row: entry.rowNum });
        } else if (
          vSaleRes.value !== null &&
          (vPriceRes.value ?? priceRes.value) !== null &&
          vSaleRes.value >= (vPriceRes.value ?? priceRes.value)!
        ) {
          errors.push({
            path: "variant.sale_price_kwd",
            message: `Variant sale price (${vSaleRes.value.toFixed(3)}) must be lower than price.`,
            row: entry.rowNum,
          });
        }

        if (!effectiveSku && !rawSize) {
          errors.push({
            path: "sku",
            row: entry.rowNum,
            message: "Provide variant sku (or variant_size + color_hex) to match variant in update mode.",
          });
        }

        updateVariants.push({
          rowNum: entry.rowNum,
          sku: effectiveSku,
          size: rawSize,
          dimension_label: rawDim,
          color_hex: parsedHex,
          hasStockQty: hasStockQtyHeader && rawStockCell !== "",
          stock_qty: stockCheck.value,
          hasLowStockThreshold: hasLowStockHeader && rawLowCell !== "",
          low_stock_threshold: lowCheck.value,
          hasPriceKwd: hasVarPriceHeader,
          price_kwd: vPriceRes.value,
          hasSalePriceKwd: hasVarSaleHeader,
          sale_price_kwd: vSaleRes.value,
          csvUpdatedAt: sanitizePlainText(entry.data.updated_at) || csvUpdatedAt,
        });
      }

      groups.push({
        slug: slug || groupKey,
        firstRow: first.rowNum,
        rows: entries.map((e) => e.rowNum),
        product: null,
        variants: [],
        csvProductId,
        csvUpdatedAt,
        hasPriceKwdColumn: hasPriceKwdHeader && sanitizePlainText(rawFirst.price_kwd) !== "",
        hasSalePriceKwdColumn: hasSalePriceKwdHeader,
        priceKwdInput: priceRes.value,
        salePriceKwdInput: saleRes.value,
        updateVariants,
        warnings,
        errors,
      });
      continue;
    }

    // ------------------------------------------------------------------------
    // MODE: create_drafts / update_drafts_full
    // ------------------------------------------------------------------------
    const nameAr = sanitizePlainText(rawFirst.name_ar, {
      maxLength: FIELD_LENGTH_CAPS.name,
      path: "name_ar",
      warnings,
      row: first.rowNum,
    });

    if (!nameEn || nameEn.length < 2) {
      errors.push({ path: "name_en", message: "name_en is required (min 2 chars).", row: first.rowNum });
    }
    if (!nameAr || nameAr.length < 2) {
      errors.push({ path: "name_ar", message: "name_ar is required (min 2 chars).", row: first.rowNum });
    }

    const catRes = normalizeCategoryValue(rawFirst.category);
    if (catRes.error || !catRes.value) {
      errors.push({ path: "category", message: catRes.error ?? "Invalid category.", row: first.rowNum });
    }
    const category = catRes.value ?? "accessories";

    const petRes = normalizePetTypesValue(rawFirst.pet_types);
    if (petRes.error || petRes.value.length === 0) {
      errors.push({ path: "pet_types", message: petRes.error ?? "Invalid pet_types.", row: first.rowNum });
    }

    const priceRes = normalizeDecimalNumber(rawFirst.price_kwd, {
      roundDecimals: 3,
      allowNull: false,
      fieldLabel: "price_kwd",
    });
    if (priceRes.error || priceRes.value === null) {
      errors.push({ path: "price_kwd", message: priceRes.error ?? "price_kwd is required.", row: first.rowNum });
    }

    const saleRes = normalizeDecimalNumber(rawFirst.sale_price_kwd, {
      roundDecimals: 3,
      fieldLabel: "sale_price_kwd",
    });
    if (saleRes.error) {
      errors.push({ path: "sale_price_kwd", message: saleRes.error, row: first.rowNum });
    } else if (
      saleRes.value !== null &&
      priceRes.value !== null &&
      saleRes.value >= priceRes.value
    ) {
      errors.push({
        path: "sale_price_kwd",
        message: `sale_price_kwd (${saleRes.value.toFixed(3)}) must be lower than price_kwd (${priceRes.value.toFixed(3)}).`,
        row: first.rowNum,
      });
    }

    const photoPrefixCheck = validateIdentifierString(rawFirst.photo_prefix);
    if (photoPrefixCheck.error) {
      errors.push({ path: "photo_prefix", message: photoPrefixCheck.error, row: first.rowNum });
    }

    const keySpecEn =
      sanitizePlainText(rawFirst.key_spec_en, {
        maxLength: FIELD_LENGTH_CAPS.keySpec,
        path: "key_spec_en",
        warnings,
        row: first.rowNum,
      }) || null;
    const keySpecAr =
      sanitizePlainText(rawFirst.key_spec_ar, {
        maxLength: FIELD_LENGTH_CAPS.keySpec,
        path: "key_spec_ar",
        warnings,
        row: first.rowNum,
      }) || null;
    const descriptionEn = sanitizePlainText(rawFirst.description_en, {
      maxLength: FIELD_LENGTH_CAPS.description,
      path: "description_en",
      warnings,
      row: first.rowNum,
    });
    const descriptionAr = sanitizePlainText(rawFirst.description_ar, {
      maxLength: FIELD_LENGTH_CAPS.description,
      path: "description_ar",
      warnings,
      row: first.rowNum,
    });
    const highlightsEn = normalizeStringListValue(rawFirst.highlights_en, {
      path: "highlights_en",
      maxItems: FIELD_LENGTH_CAPS.maxHighlights,
      maxItemLength: FIELD_LENGTH_CAPS.highlight,
      warnings,
      row: first.rowNum,
    });
    const highlightsAr = normalizeStringListValue(rawFirst.highlights_ar, {
      path: "highlights_ar",
      maxItems: FIELD_LENGTH_CAPS.maxHighlights,
      maxItemLength: FIELD_LENGTH_CAPS.highlight,
      warnings,
      row: first.rowNum,
    });
    const materialsEn =
      sanitizePlainText(rawFirst.materials_en, {
        maxLength: FIELD_LENGTH_CAPS.shortText,
        path: "materials_en",
        warnings,
        row: first.rowNum,
      }) || null;
    const materialsAr =
      sanitizePlainText(rawFirst.materials_ar, {
        maxLength: FIELD_LENGTH_CAPS.shortText,
        path: "materials_ar",
        warnings,
        row: first.rowNum,
      }) || null;
    const careEn =
      sanitizePlainText(rawFirst.care_en, {
        maxLength: FIELD_LENGTH_CAPS.shortText,
        path: "care_en",
        warnings,
        row: first.rowNum,
      }) || null;
    const careAr =
      sanitizePlainText(rawFirst.care_ar, {
        maxLength: FIELD_LENGTH_CAPS.shortText,
        path: "care_ar",
        warnings,
        row: first.rowNum,
      }) || null;

    const expressRes = normalizeBooleanValue(rawFirst.express_eligible, false);
    if (expressRes.error) {
      errors.push({ path: "express_eligible", message: expressRes.error, row: first.rowNum });
    }
    const subRes = normalizeBooleanValue(rawFirst.is_subscribable, false);
    if (subRes.error) {
      errors.push({ path: "is_subscribable", message: subRes.error, row: first.rowNum });
    }
    const subDiscRes = normalizeDecimalNumber(rawFirst.subscription_discount_percent, {
      roundDecimals: 1,
      fieldLabel: "subscription_discount_percent",
    });
    if (subDiscRes.error) {
      errors.push({
        path: "subscription_discount_percent",
        message: subDiscRes.error,
        row: first.rowNum,
      });
    } else if (subDiscRes.value !== null && subDiscRes.value > 30) {
      errors.push({
        path: "subscription_discount_percent",
        message: "subscription_discount_percent must be <= 30.",
        row: first.rowNum,
      });
    }

    // Warn when subsequent rows of same slug contain conflicting non-empty product-level values
    for (let rIdx = 1; rIdx < entries.length; rIdx++) {
      const later = entries[rIdx]!;
      for (const field of PRODUCT_LEVEL_CSV_FIELDS) {
        const firstVal = sanitizePlainText(rawFirst[field]);
        const laterVal = sanitizePlainText(later.data[field]);
        if (laterVal && firstVal !== laterVal) {
          warnings.push({
            path: field,
            row: later.rowNum,
            message: `Row ${later.rowNum} value "${laterVal}" differs from first row of slug "${slug}" ("${firstVal || "empty"}"). Using first row's value.`,
          });
        }
      }
    }

    const variants: NormalizedVariant[] = [];
    for (const entry of entries) {
      const vRes = normalizeVariantRecord(entry.data, {
        productSlug: slug || "prod",
        category,
        productPriceKwd: priceRes.value,
        row: entry.rowNum,
        pathPrefix: "variant",
      });
      warnings.push(...vRes.warnings);
      errors.push(...vRes.errors);

      if (vRes.value) {
        const candidateSku = vRes.value.sku;
        const firstSeenRow = fileSeenSkus.get(candidateSku);
        if (firstSeenRow !== undefined) {
          errors.push({
            path: "sku",
            row: entry.rowNum,
            message: `Duplicate SKU "${candidateSku}" (already defined at row ${firstSeenRow}).`,
          });
        } else {
          fileSeenSkus.set(candidateSku, entry.rowNum);
          variants.push(vRes.value);
        }
      }
    }

    const normalizedMasterSku = slug
      ? `PWV-${slug.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`.slice(0, 64)
      : `PWV-${getCategoryVariantSchema(category).defaultOption}`
          .toUpperCase()
          .replace(/[^A-Z0-9-]+/g, "-")
          .slice(0, 64);

    const validProduct: NormalizedProductImport | null =
      errors.length === 0 && priceRes.value !== null && variants.length > 0
        ? {
            slug,
            name_en: nameEn,
            name_ar: nameAr,
            description_en: descriptionEn,
            description_ar: descriptionAr,
            category,
            pet_types: petRes.value,
            price_kwd: priceRes.value,
            sale_price_kwd: saleRes.value,
            sku: normalizedMasterSku,
            photo_prefix: photoPrefixCheck.value,
            key_spec_en: keySpecEn,
            key_spec_ar: keySpecAr,
            highlights_en: highlightsEn,
            highlights_ar: highlightsAr,
            materials_en: materialsEn,
            materials_ar: materialsAr,
            care_en: careEn,
            care_ar: careAr,
            express_eligible: expressRes.value,
            is_subscribable: subRes.value,
            subscription_discount_percent: subDiscRes.value,
            bundle_spotlight: false,
            tags: [],
            variants,
          }
        : null;

    groups.push({
      slug: slug || groupKey,
      firstRow: first.rowNum,
      rows: entries.map((e) => e.rowNum),
      product: validProduct,
      variants,
      csvProductId,
      csvUpdatedAt,
      hasPriceKwdColumn: hasPriceKwdHeader,
      hasSalePriceKwdColumn: hasSalePriceKwdHeader,
      priceKwdInput: priceRes.value,
      salePriceKwdInput: saleRes.value,
      updateVariants: [],
      warnings,
      errors,
    });
  }

  return {
    totalRows: dataRows.length,
    groups,
    warnings: globalWarnings,
    errors: globalErrors,
    detectedDelimiter: parsed.meta.delimiter || ",",
  };
}
