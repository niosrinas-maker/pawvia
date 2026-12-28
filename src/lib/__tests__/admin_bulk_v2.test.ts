// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkImageAspectRatio,
  compressProductImageFile,
} from "@/lib/admin/image-pipeline";
import {
  buildCatalogExportCsv,
  buildPhotoNamingCheatSheet,
  classifyPhotoDropBatch,
  computeBulkImportPlan,
  escapeCsvFormulaCell,
  parseProductPhotoFilename,
  parseProductsCsv,
  SPREADSHEET_PLAIN_TEXT_ERROR,
  stripCsvFormulaPrefix,
  validateIdentifierString,
} from "@/lib/product-import";
import type { ProductWithVariants } from "@/types/db";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockRevalidateTag = vi.fn();
const mockImageCompression = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSessionServerClient: async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
}));

vi.mock("browser-image-compression", () => ({
  default: (...args: unknown[]) => mockImageCompression(...args),
}));

function makeProduct(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "nordic-knit-coat",
    name_en: "Nordic Knit Coat",
    name_ar: "معطف محبوك نورديك",
    description_en: "Warm winter knit",
    description_ar: "معطف دافئ",
    category: "clothing",
    pet_types: ["dog"],
    price_kwd: 5.0,
    sale_price_kwd: null,
    sku: "PWV-NORDIC",
    photo_prefix: "NORDIC-COAT",
    images: { main: "https://cdn.example.com/nordic-main.webp" },
    model_3d_url: null,
    animation_config: {
      version: 1,
      preset: "levitation",
      speed: "medium",
      autoPlay: true,
      stage: "warm_cream",
      intensity: 60,
    },
    tags: [],
    bundle_with: [],
    bundle_discount_percent: 15,
    is_new: false,
    is_best_seller: false,
    is_featured: false,
    is_active: true,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    product_variants: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        product_id: "11111111-1111-4111-8111-111111111111",
        size: "M",
        color_name: "Espresso",
        color_hex: "#3B2318",
        stock_qty: 10,
        sku: "NORDIC-M-ESP",
        low_stock_threshold: 3,
        updated_at: "2026-12-10T10:00:00.000Z",
      },
    ],
    product_media: [],
    ...overrides,
  };
}

describe("CSV Identifier Safety & Formula Injection Protection", () => {
  it("rejects scientific notation and trailing .0 on sku, barcode, and photo_prefix", () => {
    expect(validateIdentifierString("8.7127E+12").error).toBe(SPREADSHEET_PLAIN_TEXT_ERROR);
    expect(validateIdentifierString("871270000123.0").error).toBe(SPREADSHEET_PLAIN_TEXT_ERROR);
    expect(validateIdentifierString(" 871270000123\u200B ").value).toBe("871270000123");

    const badCsv =
      "slug,name_en,name_ar,category,pet_types,price_kwd,photo_prefix,variant_size,color_name_en,color_hex,sku,barcode,stock_qty\n" +
      "p1,Coat,معطف,clothing,dog,5.000,1.23E+5,S,Black,#1B1B1B,8.71E+12,99001122.0,4\n";
    const parsed = parseProductsCsv(badCsv);
    const errs = parsed.groups[0]?.errors ?? [];
    expect(errs.filter((e) => e.message === SPREADSHEET_PLAIN_TEXT_ERROR).length).toBeGreaterThanOrEqual(3);
  });

  it("neutralizes CSV injection on export and restores safely on import round-trip", () => {
    expect(escapeCsvFormulaCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvFormulaCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(escapeCsvFormulaCell("-10% wool")).toBe("'-10% wool");
    expect(escapeCsvFormulaCell("@admin")).toBe("'@admin");
    expect(stripCsvFormulaPrefix("'=1+1")).toBe("=1+1");
    expect(stripCsvFormulaPrefix("'twas cozy")).toBe("'twas cozy");

    const formulaProd = makeProduct({
      name_en: "=HYPERLINK(\"http://evil\")",
      description_en: "-10% off winter warm knit",
      sale_price_kwd: 4.0,
    });
    const exported = buildCatalogExportCsv([formulaProd]);
    expect(exported.startsWith("\uFEFF")).toBe(true);
    expect(exported).toContain("'=HYPERLINK");
    expect(exported).toContain("'-10% off winter warm knit");

    // Round-trip: edit price and stock in exported CSV -> parseProductsCsv in update_prices_stock
    const editedCsv = exported
      .replace('"5.000"', '"6.000"')
      .replace('"10"', '"5"');
    const reParsed = parseProductsCsv(editedCsv, { mode: "update_prices_stock" });
    expect(reParsed.errors).toEqual([]);
    expect(reParsed.groups[0]?.priceKwdInput).toBe(6.0);
    expect(reParsed.groups[0]?.updateVariants[0]?.stock_qty).toBe(5);
  });
});

describe("Safe Update Modes, Add/Set Stock, Risk Flags & Stale Conflicts", () => {
  it("computes Add vs Set stock, risky flags, and updated_at conflicts cleanly", () => {
    const live = makeProduct({
      price_kwd: 10.0,
      updated_at: "2026-12-20T12:00:00.000Z",
      product_variants: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          product_id: "11111111-1111-4111-8111-111111111111",
          size: "M",
          color_name: "Espresso",
          color_hex: "#3B2318",
          stock_qty: 20,
          sku: "NORDIC-M-ESP",
          low_stock_threshold: 3,
          updated_at: "2026-12-20T12:00:00.000Z",
        },
      ],
    });

    const csv =
      "slug,sku,price_kwd,sale_price_kwd,stock_qty,low_stock_threshold,updated_at\n" +
      "nordic-knit-coat,NORDIC-M-ESP,2.000,,4,5,2026-12-10T10:00:00.000Z\n";

    const parsed = parseProductsCsv(csv, { mode: "update_prices_stock" });
    expect(parsed.errors).toEqual([]);

    // 1. Stale conflict blocks update when overwriteConflicts = false
    const conflictPlan = computeBulkImportPlan({
      parsedCsv: parsed,
      existingProducts: [live],
      mode: "update_prices_stock",
      stockMode: "add",
      overwriteConflicts: false,
    });
    expect(conflictPlan.conflicts).toHaveLength(1);
    expect(conflictPlan.actionablePayloads).toHaveLength(0);

    // 2. overwriteConflicts = true + Add mode computes 20 + 4 = 24 and flags >50% price drop
    const addPlan = computeBulkImportPlan({
      parsedCsv: parsed,
      existingProducts: [live],
      mode: "update_prices_stock",
      stockMode: "add",
      overwriteConflicts: true,
    });
    expect(addPlan.riskyFlags.some((f) => f.code === "price_change_gt_50pct")).toBe(true);
    expect(addPlan.diffRows.find((d) => d.field === "stock_qty")?.newValue).toBe("24");
    // Ensures payload does NOT carry copy fields like name_en or images
    expect(addPlan.actionablePayloads[0]).not.toHaveProperty("name_en");
    expect(addPlan.actionablePayloads[0]).not.toHaveProperty("images");

    // 3. Set mode sets stock = 4 (decrease from 20 -> flags stock_decrease)
    const setPlan = computeBulkImportPlan({
      parsedCsv: parsed,
      existingProducts: [live],
      mode: "update_prices_stock",
      stockMode: "set",
      overwriteConflicts: true,
    });
    expect(setPlan.diffRows.find((d) => d.field === "stock_qty")?.newValue).toBe("4");
    expect(setPlan.riskyFlags.some((f) => f.code === "stock_decrease")).toBe(true);
  });
});

describe("SKU Photo Matching, Aspect Ratios, PNG Alpha & Cheat Sheet", () => {
  it("parses hyphenated SKU slots and preserves Prompt 2 {slug}__{color}__{slot} compatibility", () => {
    const skuStudio = parseProductPhotoFilename("NORDIC-COAT-M-ESP-studio.png");
    expect(skuStudio.ok).toBe(true);
    if (skuStudio.ok) {
      expect(skuStudio.prefix).toBe("NORDIC-COAT-M-ESP");
      expect(skuStudio.slotKind).toBe("main");
      expect(skuStudio.canonicalSlot).toBe("main");
    }

    const skuLife2 = parseProductPhotoFilename("studio-coat-lifestyle-2.webp");
    expect(skuLife2.ok).toBe(true);
    if (skuLife2.ok) {
      expect(skuLife2.prefix).toBe("studio-coat");
      expect(skuLife2.slotKind).toBe("lifestyle");
      expect(skuLife2.slotIndex).toBe(2);
    }

    const legacyPrompt2 = parseProductPhotoFilename("nordic-knit-coat __ Espresso __ front.JPG");
    expect(legacyPrompt2.ok).toBe(true);
    if (legacyPrompt2.ok) {
      expect(legacyPrompt2.prefix).toBe("nordic-knit-coat");
      expect(legacyPrompt2.colorNameRaw).toBe("Espresso");
      expect(legacyPrompt2.slotKind).toBe("front");
    }
  });

  it("resolves variant SKU -> photo_prefix -> slug, auto-binds variant/color, and detects ambiguous prefixes", () => {
    const p1 = makeProduct({
      id: "11111111-1111-4111-8111-111111111111",
      slug: "nordic-coat",
      photo_prefix: "SHARED-PREFIX",
      product_variants: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          product_id: "11111111-1111-4111-8111-111111111111",
          size: "M",
          color_name: "Espresso",
          color_hex: "#3B2318",
          stock_qty: 4,
          sku: "NORDIC-M-ESP",
          low_stock_threshold: 3,
        },
      ],
    });
    const p2 = makeProduct({
      id: "33333333-3333-4333-8333-333333333333",
      slug: "plush-coat",
      photo_prefix: "SHARED-PREFIX",
      product_variants: [],
    });

    const batch = classifyPhotoDropBatch(
      [
        new File(["a"], "NORDIC-M-ESP-studio.png", { type: "image/png" }),
        new File(["b"], "SHARED-PREFIX-macro.jpg", { type: "image/jpeg" }),
      ],
      [p1, p2],
    );

    expect(batch.matched).toHaveLength(1);
    expect(batch.matched[0]?.matchedBy).toBe("variant_sku");
    expect(batch.matched[0]?.colorMatch.colorHex).toBe("#3B2318");
    expect(batch.matched[0]?.colorMatch.variantId).toBe("22222222-2222-4222-8222-222222222222");

    expect(batch.ambiguous).toHaveLength(1);
    expect(batch.ambiguous[0]?.matchingSlugs).toEqual(["nordic-coat", "plush-coat"]);
  });

  it("checks 1:1 studio and 4:5 lifestyle/macro ratios with 3% tolerance, alpha default, and draft cheat sheet", async () => {
    expect(checkImageAspectRatio(1000, 1000, "main").matches).toBe(true);
    expect(checkImageAspectRatio(1020, 1000, "main").matches).toBe(true);
    expect(checkImageAspectRatio(1600, 900, "main").matches).toBe(false);
    expect(checkImageAspectRatio(800, 1000, "lifestyle").matches).toBe(true);
    expect(checkImageAspectRatio(1200, 1000, "macro").matches).toBe(false);

    mockImageCompression.mockResolvedValueOnce(new File(["webp-alpha"], "out.webp", { type: "image/webp" }));
    const res = await compressProductImageFile(
      new File(["png"], "coat-studio.png", { type: "image/png" }),
      { slotName: "main" }, // flattenCream defaults to false (preserves alpha)
    );
    expect(res.ok).toBe(true);
    expect(mockImageCompression).toHaveBeenCalledWith(
      expect.any(File),
      expect.objectContaining({ fileType: "image/webp", initialQuality: 0.85, maxWidthOrHeight: 1600 }),
    );

    const draft = makeProduct({ is_active: false });
    const cheatSheet = buildPhotoNamingCheatSheet([draft]);
    expect(cheatSheet).toContain("NORDIC-M-ESP-studio.webp");
    expect(cheatSheet).toContain("NORDIC-M-ESP-lifestyle.webp");
    expect(cheatSheet).toContain("NORDIC-M-ESP-macro.webp");
  });
});

describe("API Guards, Export, Rollback, Undo RPC & 0016 Migration Security", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("guards GET /api/admin/products/export with 401/403 and exports UTF-8 BOM CSV for admin", async () => {
    const { GET } = await import("@/app/api/admin/products/export/route");

    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const anon = await GET();
    expect(anon.status).toBe(401);

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "u1", app_metadata: { role: "customer" } } },
      error: null,
    });
    const cust = await GET();
    expect(cust.status).toBe(403);

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        order: async () => ({ data: [makeProduct()], error: null }),
      }),
    });
    const ok = await GET();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-disposition")).toMatch(/pawvia-catalog-\d{4}-\d{2}-\d{2}\.csv/);
    const rawBuf = Buffer.from(await ok.arrayBuffer());
    // UTF-8 BOM: 0xEF 0xBB 0xBF
    expect(Array.from(rawBuf.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const body = rawBuf.toString("utf8");
    expect(body).toContain("NORDIC-M-ESP");
  });

  it("requires reviewedRisky confirmation on flagged changes and propagates RPC rollback errors", async () => {
    const { POST } = await import("@/app/api/admin/products/bulk-import/route");

    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });
    mockFrom.mockImplementation(() => ({
      select: () => ({
        in: async () => ({ data: [makeProduct({ price_kwd: 10.0 })], error: null }),
      }),
    }));

    const riskyCsv =
      "slug,sku,price_kwd,stock_qty\n" +
      "nordic-knit-coat,NORDIC-M-ESP,1.000,5\n";

    // Blocked without reviewedRisky=true
    const unreviewed = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({
          csvText: riskyCsv,
          mode: "update_prices_stock",
          stockMode: "add",
          reviewedRisky: false,
        }),
      }),
    );
    expect(unreviewed.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();

    // Confirmed, but RPC rolls back -> 400 with error message
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "Transaction rolled back" } });
    const rolledBack = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({
          csvText: riskyCsv,
          mode: "update_prices_stock",
          stockMode: "add",
          reviewedRisky: true,
        }),
      }),
    );
    expect(rolledBack.status).toBe(400);
  });

  it("enforces auth and calls admin_undo_import_batch in POST /api/admin/products/imports/[id]/undo + checks 0016 SQL", async () => {
    const { POST } = await import("@/app/api/admin/products/imports/[id]/undo/route");
    const batchId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const anon = await POST(
      new NextRequest(`http://localhost:3000/api/admin/products/imports/${batchId}/undo`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: batchId }) },
    );
    expect(anon.status).toBe(401);

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({
      data: {
        ok: true,
        undo_batch_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        restored_count: 2,
        deleted_drafts_count: 1,
        skipped_count: 1,
        skipped_details: [{ entity: "product", entity_id: "p2", field: "price_kwd", reason: "Modified since import batch" }],
      },
      error: null,
    });

    const ok = await POST(
      new NextRequest(`http://localhost:3000/api/admin/products/imports/${batchId}/undo`, {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ id: batchId }) },
    );
    expect(ok.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith("admin_undo_import_batch", { p_batch_id: batchId });
    expect(mockRevalidateTag).toHaveBeenCalledWith("catalog-counts", "max");
    expect(mockRevalidateTag).toHaveBeenCalledWith("collection-counts", "max");

    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0016_admin_bulk_import_v2.sql"),
      "utf8",
    );
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.import_batches");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.import_changes");
    expect(sql).toContain("ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.admin_undo_import_batch(p_batch_id uuid)");
    expect(sql).toContain("v_cur_json = v_change.new_value");
    expect(sql).toContain("v_prod.is_active = true OR v_has_orders");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.admin_undo_import_batch(uuid) TO authenticated");
  });
});
