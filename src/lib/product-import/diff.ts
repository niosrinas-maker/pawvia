import type { BulkImportMode, ParsedCsvImportResult, ParsedCsvProductGroup } from "@/lib/product-import/csv";
import type { ImportIssue } from "@/lib/product-import/normalize";
import type { ProductVariantRow, ProductWithVariants } from "@/types/db";

export type RiskyChangeCode =
  | "stock_decrease"
  | "sale_gte_price"
  | "price_change_gt_50pct"
  | "price_zero"
  | "stock_jump_gt_500";

export interface ImportDiffRow {
  slug: string;
  sku: string | null;
  entity: "product" | "variant";
  field: string;
  oldValue: string;
  newValue: string;
  isRisky: boolean;
}

export interface RiskyChangeFlag {
  slug: string;
  sku: string | null;
  row: number;
  code: RiskyChangeCode;
  message: string;
}

export interface StaleConflictRow {
  slug: string;
  sku: string | null;
  row: number;
  csvUpdatedAt: string;
  dbUpdatedAt: string;
}

export interface SkippedImportItem {
  row: number;
  slug: string;
  reason: string;
}

export interface BulkImportPlanResult {
  diffRows: ImportDiffRow[];
  riskyFlags: RiskyChangeFlag[];
  conflicts: StaleConflictRow[];
  skippedRows: SkippedImportItem[];
  errors: ImportIssue[];
  actionablePayloads: Array<Record<string, unknown>>;
}

function isStaleTimestamp(csvUpdatedAt: string | null, dbUpdatedAt: string | undefined): boolean {
  if (!csvUpdatedAt || !dbUpdatedAt) return false;
  const csvMs = Date.parse(csvUpdatedAt);
  const dbMs = Date.parse(dbUpdatedAt);
  if (!Number.isFinite(csvMs) || !Number.isFinite(dbMs)) return false;
  return dbMs > csvMs + 1000;
}

function findMatchingVariant(
  product: ProductWithVariants,
  candidate: {
    sku?: string | null;
    size?: string | null;
    dimension_label?: string | null;
    color_hex?: string | null;
  },
): ProductVariantRow | undefined {
  const variants = product.product_variants ?? [];
  if (candidate.sku) {
    const upperSku = candidate.sku.trim().toUpperCase();
    const bySku = variants.find((v) => v.sku.trim().toUpperCase() === upperSku);
    if (bySku) return bySku;
  }
  const sizeNorm = (candidate.size ?? "").trim();
  const dimNorm = (candidate.dimension_label ?? "").trim();
  const hexNorm = (candidate.color_hex ?? "").trim().toUpperCase();
  if (!sizeNorm) return undefined;
  return variants.find(
    (v) =>
      v.size === sizeNorm &&
      (v.dimension_label ?? "").trim() === dimNorm &&
      (!hexNorm || v.color_hex.toUpperCase() === hexNorm),
  );
}

function evaluatePriceAndStockRisks(params: {
  slug: string;
  sku: string | null;
  row: number;
  oldPrice: number;
  newPrice: number;
  effectiveSale: number | null;
  oldStock?: number;
  newStock?: number;
  riskyFlags: RiskyChangeFlag[];
}) {
  const { slug, sku, row, oldPrice, newPrice, effectiveSale, oldStock, newStock, riskyFlags } =
    params;

  if (newPrice === 0) {
    riskyFlags.push({
      slug,
      sku,
      row,
      code: "price_zero",
      message: `${sku ? `Variant ${sku}` : slug} sets price to 0.000 KWD.`,
    });
  }

  if (oldPrice > 0 && Math.abs(newPrice - oldPrice) / oldPrice > 0.5) {
    riskyFlags.push({
      slug,
      sku,
      row,
      code: "price_change_gt_50pct",
      message: `${sku ? `Variant ${sku}` : slug} price changes >50% (${oldPrice.toFixed(3)} -> ${newPrice.toFixed(3)} KWD).`,
    });
  }

  if (effectiveSale !== null && effectiveSale >= newPrice) {
    riskyFlags.push({
      slug,
      sku,
      row,
      code: "sale_gte_price",
      message: `${sku ? `Variant ${sku}` : slug} sale price (${effectiveSale.toFixed(3)}) >= price (${newPrice.toFixed(3)}).`,
    });
  }

  if (typeof oldStock === "number" && typeof newStock === "number") {
    if (newStock < oldStock) {
      riskyFlags.push({
        slug,
        sku,
        row,
        code: "stock_decrease",
        message: `Variant ${sku ?? slug} stock decreases (${oldStock} -> ${newStock}).`,
      });
    }
    if (Math.abs(newStock - oldStock) > 500) {
      riskyFlags.push({
        slug,
        sku,
        row,
        code: "stock_jump_gt_500",
        message: `Variant ${sku ?? slug} stock jumps by >500 units (${oldStock} -> ${newStock}).`,
      });
    }
  }
}

/**
 * Computes field-level diffs, risky change warnings, stale-row `updated_at` conflicts,
 * skips, DB SKU collisions, and final RPC payloads across all 3 safe import modes.
 */
export function computeBulkImportPlan(params: {
  parsedCsv: ParsedCsvImportResult;
  existingProducts: ProductWithVariants[];
  existingVariantSkus?: Array<{ sku: string; product_id: string }>;
  mode: BulkImportMode;
  stockMode: "add" | "set";
  updateExistingDrafts?: boolean;
  overwriteConflicts: boolean;
}): BulkImportPlanResult {
  const {
    parsedCsv,
    existingProducts,
    existingVariantSkus = [],
    mode,
    stockMode,
    updateExistingDrafts = false,
    overwriteConflicts,
  } = params;

  const bySlug = new Map(existingProducts.map((p) => [p.slug.toLowerCase(), p]));
  const dbSkuOwner = new Map(existingVariantSkus.map((v) => [v.sku.toUpperCase(), v.product_id]));

  const diffRows: ImportDiffRow[] = [];
  const riskyFlags: RiskyChangeFlag[] = [];
  const conflicts: StaleConflictRow[] = [];
  const skippedRows: SkippedImportItem[] = [];
  const errors: ImportIssue[] = [];
  const actionablePayloads: Array<Record<string, unknown>> = [];

  for (const grp of parsedCsv.groups) {
    const existing = bySlug.get(grp.slug.toLowerCase());

    // ----------------------------------------------------------------------
    // MODE B: update_prices_stock
    // ----------------------------------------------------------------------
    if (mode === "update_prices_stock") {
      if (!existing) {
        for (const r of grp.rows) {
          skippedRows.push({
            row: r,
            slug: grp.slug,
            reason: `Product slug "${grp.slug}" not found (update mode only modifies existing products).`,
          });
        }
        continue;
      }

      if (isStaleTimestamp(grp.csvUpdatedAt, existing.updated_at) && !overwriteConflicts) {
        conflicts.push({
          slug: grp.slug,
          sku: null,
          row: grp.firstRow,
          csvUpdatedAt: grp.csvUpdatedAt!,
          dbUpdatedAt: existing.updated_at,
        });
        continue;
      }

      const nextProdPrice =
        grp.hasPriceKwdColumn && grp.priceKwdInput !== null ? grp.priceKwdInput : existing.price_kwd;
      const nextProdSale = grp.hasSalePriceKwdColumn
        ? grp.salePriceKwdInput
        : existing.sale_price_kwd;

      if (nextProdSale !== null && nextProdSale >= nextProdPrice) {
        errors.push({
          path: "sale_price_kwd",
          row: grp.firstRow,
          message: `Product "${grp.slug}" sale_price_kwd (${nextProdSale.toFixed(3)}) must be lower than price_kwd (${nextProdPrice.toFixed(3)}).`,
        });
        continue;
      }

      if (nextProdPrice !== existing.price_kwd) {
        const beforeCount = riskyFlags.length;
        evaluatePriceAndStockRisks({
          slug: grp.slug,
          sku: null,
          row: grp.firstRow,
          oldPrice: existing.price_kwd,
          newPrice: nextProdPrice,
          effectiveSale: nextProdSale,
          riskyFlags,
        });
        diffRows.push({
          slug: grp.slug,
          sku: null,
          entity: "product",
          field: "price_kwd",
          oldValue: Number(existing.price_kwd).toFixed(3),
          newValue: Number(nextProdPrice).toFixed(3),
          isRisky: riskyFlags.length > beforeCount,
        });
      }

      if ((nextProdSale ?? null) !== (existing.sale_price_kwd ?? null)) {
        diffRows.push({
          slug: grp.slug,
          sku: null,
          entity: "product",
          field: "sale_price_kwd",
          oldValue: existing.sale_price_kwd !== null ? Number(existing.sale_price_kwd).toFixed(3) : "—",
          newValue: nextProdSale !== null ? Number(nextProdSale).toFixed(3) : "—",
          isRisky: false,
        });
      }

      const variantPayloads: Array<Record<string, unknown>> = [];

      for (const uv of grp.updateVariants) {
        const dbVar = findMatchingVariant(existing, uv);
        if (!dbVar) {
          skippedRows.push({
            row: uv.rowNum,
            slug: grp.slug,
            reason: `Variant "${uv.sku || uv.size || "row"}" not found on "${grp.slug}".`,
          });
          continue;
        }

        const dbVarUpdatedAt = dbVar.updated_at ?? existing.updated_at;
        if (isStaleTimestamp(uv.csvUpdatedAt, dbVarUpdatedAt) && !overwriteConflicts) {
          conflicts.push({
            slug: grp.slug,
            sku: dbVar.sku,
            row: uv.rowNum,
            csvUpdatedAt: uv.csvUpdatedAt!,
            dbUpdatedAt: dbVarUpdatedAt,
          });
          continue;
        }

        const newStock = uv.hasStockQty && uv.stock_qty !== null
          ? stockMode === "add"
            ? Math.max(0, dbVar.stock_qty + uv.stock_qty)
            : Math.max(0, uv.stock_qty)
          : dbVar.stock_qty;

        const nextVarPrice = uv.hasPriceKwd ? uv.price_kwd : (dbVar.price_kwd ?? null);
        const nextVarSale = uv.hasSalePriceKwd ? uv.sale_price_kwd : (dbVar.sale_price_kwd ?? null);
        const nextLowStock =
          uv.hasLowStockThreshold && uv.low_stock_threshold !== null
            ? uv.low_stock_threshold
            : dbVar.low_stock_threshold;

        const effBasePrice = nextVarPrice ?? nextProdPrice;
        const oldEffBasePrice = dbVar.price_kwd ?? existing.price_kwd;

        if (nextVarSale !== null && nextVarSale >= effBasePrice) {
          errors.push({
            path: "variant.sale_price_kwd",
            row: uv.rowNum,
            message: `Variant "${dbVar.sku}" sale price (${nextVarSale.toFixed(3)}) must be lower than price (${effBasePrice.toFixed(3)}).`,
          });
          continue;
        }

        if (newStock !== dbVar.stock_qty) {
          const beforeCount = riskyFlags.length;
          evaluatePriceAndStockRisks({
            slug: grp.slug,
            sku: dbVar.sku,
            row: uv.rowNum,
            oldPrice: oldEffBasePrice,
            newPrice: effBasePrice,
            effectiveSale: nextVarSale,
            oldStock: dbVar.stock_qty,
            newStock,
            riskyFlags,
          });
          diffRows.push({
            slug: grp.slug,
            sku: dbVar.sku,
            entity: "variant",
            field: "stock_qty",
            oldValue: String(dbVar.stock_qty),
            newValue: String(newStock),
            isRisky: riskyFlags.length > beforeCount,
          });
        } else if ((nextVarPrice ?? null) !== (dbVar.price_kwd ?? null) && nextVarPrice !== null) {
          const beforeCount = riskyFlags.length;
          evaluatePriceAndStockRisks({
            slug: grp.slug,
            sku: dbVar.sku,
            row: uv.rowNum,
            oldPrice: oldEffBasePrice,
            newPrice: nextVarPrice,
            effectiveSale: nextVarSale,
            riskyFlags,
          });
          diffRows.push({
            slug: grp.slug,
            sku: dbVar.sku,
            entity: "variant",
            field: "price_kwd",
            oldValue: dbVar.price_kwd !== null && dbVar.price_kwd !== undefined ? Number(dbVar.price_kwd).toFixed(3) : "—",
            newValue: Number(nextVarPrice).toFixed(3),
            isRisky: riskyFlags.length > beforeCount,
          });
        } else if ((nextVarPrice ?? null) !== (dbVar.price_kwd ?? null)) {
          diffRows.push({
            slug: grp.slug,
            sku: dbVar.sku,
            entity: "variant",
            field: "price_kwd",
            oldValue: dbVar.price_kwd !== null && dbVar.price_kwd !== undefined ? Number(dbVar.price_kwd).toFixed(3) : "—",
            newValue: "—",
            isRisky: false,
          });
        }

        if ((nextVarSale ?? null) !== (dbVar.sale_price_kwd ?? null)) {
          diffRows.push({
            slug: grp.slug,
            sku: dbVar.sku,
            entity: "variant",
            field: "sale_price_kwd",
            oldValue:
              dbVar.sale_price_kwd !== null && dbVar.sale_price_kwd !== undefined
                ? Number(dbVar.sale_price_kwd).toFixed(3)
                : "—",
            newValue: nextVarSale !== null ? Number(nextVarSale).toFixed(3) : "—",
            isRisky: false,
          });
        }

        if (nextLowStock !== dbVar.low_stock_threshold) {
          diffRows.push({
            slug: grp.slug,
            sku: dbVar.sku,
            entity: "variant",
            field: "low_stock_threshold",
            oldValue: String(dbVar.low_stock_threshold),
            newValue: String(nextLowStock),
            isRisky: false,
          });
        }

        variantPayloads.push({
          sku: dbVar.sku,
          size: dbVar.size,
          dimension_label: dbVar.dimension_label ?? null,
          color_hex: dbVar.color_hex,
          ...(uv.hasStockQty && uv.stock_qty !== null ? { stock_qty: uv.stock_qty } : {}),
          ...(uv.hasPriceKwd ? { price_kwd: nextVarPrice } : {}),
          ...(uv.hasSalePriceKwd ? { sale_price_kwd: nextVarSale } : {}),
          ...(uv.hasLowStockThreshold && uv.low_stock_threshold !== null
            ? { low_stock_threshold: nextLowStock }
            : {}),
          ...(uv.csvUpdatedAt ? { csv_updated_at: uv.csvUpdatedAt } : {}),
        });
      }

      if (variantPayloads.length > 0 || grp.hasPriceKwdColumn || grp.hasSalePriceKwdColumn) {
        actionablePayloads.push({
          slug: grp.slug,
          ...(grp.hasPriceKwdColumn && grp.priceKwdInput !== null
            ? { price_kwd: nextProdPrice }
            : {}),
          ...(grp.hasSalePriceKwdColumn ? { sale_price_kwd: nextProdSale } : {}),
          ...(grp.csvUpdatedAt ? { csv_updated_at: grp.csvUpdatedAt } : {}),
          variants: variantPayloads,
        });
      }
      continue;
    }

    // ----------------------------------------------------------------------
    // MODE A & C: create_drafts / update_drafts_full
    // ----------------------------------------------------------------------
    if (existing) {
      if (existing.is_active) {
        for (const r of grp.rows) {
          skippedRows.push({
            row: r,
            slug: grp.slug,
            reason: "Existing live product (is_active = true) is never overwritten",
          });
        }
        continue;
      }

      if (mode === "create_drafts" && !updateExistingDrafts) {
        for (const r of grp.rows) {
          skippedRows.push({
            row: r,
            slug: grp.slug,
            reason: "Existing draft slug skipped (enable 'Update draft products' to overwrite drafts)",
          });
        }
        continue;
      }

      if (isStaleTimestamp(grp.csvUpdatedAt, existing.updated_at) && !overwriteConflicts) {
        conflicts.push({
          slug: grp.slug,
          sku: null,
          row: grp.firstRow,
          csvUpdatedAt: grp.csvUpdatedAt!,
          dbUpdatedAt: existing.updated_at,
        });
        continue;
      }
    } else if (mode === "update_drafts_full") {
      for (const r of grp.rows) {
        skippedRows.push({
          row: r,
          slug: grp.slug,
          reason: `Draft slug "${grp.slug}" not found (switch to Create drafts to add new products).`,
        });
      }
      continue;
    }

    if (!grp.product) continue;

    // DB SKU collision check (against other products)
    const existingOwnerId = existing?.id ?? null;
    let hasSkuCollision = false;
    grp.variants.forEach((v, vIdx) => {
      const ownerId = dbSkuOwner.get(v.sku.toUpperCase());
      if (ownerId && ownerId !== existingOwnerId) {
        hasSkuCollision = true;
        errors.push({
          path: "sku",
          row: grp.rows[vIdx] ?? grp.firstRow,
          message: `Variant SKU "${v.sku}" already exists in the database.`,
        });
      }
    });
    if (hasSkuCollision) continue;

    collectDraftDiffsAndRisks(grp, existing, stockMode, diffRows, riskyFlags);

    actionablePayloads.push({
      ...grp.product,
      ...(grp.csvUpdatedAt ? { csv_updated_at: grp.csvUpdatedAt } : {}),
    });
  }

  return {
    diffRows,
    riskyFlags,
    conflicts,
    skippedRows,
    errors,
    actionablePayloads,
  };
}

function collectDraftDiffsAndRisks(
  grp: ParsedCsvProductGroup,
  existing: ProductWithVariants | undefined,
  stockMode: "add" | "set",
  diffRows: ImportDiffRow[],
  riskyFlags: RiskyChangeFlag[],
) {
  if (!grp.product) return;

  if (!existing) {
    if (grp.product.price_kwd === 0) {
      riskyFlags.push({
        slug: grp.slug,
        sku: null,
        row: grp.firstRow,
        code: "price_zero",
        message: `New draft "${grp.slug}" has price 0.000 KWD.`,
      });
    }
    diffRows.push({
      slug: grp.slug,
      sku: null,
      entity: "product",
      field: "__new_draft",
      oldValue: "—",
      newValue: `${grp.product.name_en} (${grp.product.price_kwd.toFixed(3)} KWD)`,
      isRisky: grp.product.price_kwd === 0,
    });
    for (const v of grp.variants) {
      if (v.stock_qty > 500) {
        riskyFlags.push({
          slug: grp.slug,
          sku: v.sku,
          row: grp.firstRow,
          code: "stock_jump_gt_500",
          message: `New variant "${v.sku}" starts with >500 stock (${v.stock_qty}).`,
        });
      }
    }
    return;
  }

  if (existing.price_kwd !== grp.product.price_kwd) {
    const before = riskyFlags.length;
    evaluatePriceAndStockRisks({
      slug: grp.slug,
      sku: null,
      row: grp.firstRow,
      oldPrice: existing.price_kwd,
      newPrice: grp.product.price_kwd,
      effectiveSale: grp.product.sale_price_kwd,
      riskyFlags,
    });
    diffRows.push({
      slug: grp.slug,
      sku: null,
      entity: "product",
      field: "price_kwd",
      oldValue: Number(existing.price_kwd).toFixed(3),
      newValue: grp.product.price_kwd.toFixed(3),
      isRisky: riskyFlags.length > before,
    });
  }

  if (existing.name_en !== grp.product.name_en) {
    diffRows.push({
      slug: grp.slug,
      sku: null,
      entity: "product",
      field: "name_en",
      oldValue: existing.name_en,
      newValue: grp.product.name_en,
      isRisky: false,
    });
  }

  for (const v of grp.variants) {
    const match = findMatchingVariant(existing, v);
    const oldStock = match?.stock_qty ?? 0;
    const newStock = match && stockMode === "add" ? oldStock + v.stock_qty : v.stock_qty;
    if (!match || newStock !== oldStock) {
      const before = riskyFlags.length;
      evaluatePriceAndStockRisks({
        slug: grp.slug,
        sku: v.sku,
        row: grp.firstRow,
        oldPrice: match?.price_kwd ?? existing.price_kwd,
        newPrice: v.price_kwd ?? grp.product.price_kwd,
        effectiveSale: v.sale_price_kwd ?? grp.product.sale_price_kwd,
        oldStock,
        newStock,
        riskyFlags,
      });
      diffRows.push({
        slug: grp.slug,
        sku: v.sku,
        entity: "variant",
        field: "stock_qty",
        oldValue: match ? String(oldStock) : "new",
        newValue: String(newStock),
        isRisky: riskyFlags.length > before,
      });
    }
  }
}
