// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyAutoFillToEditorState,
  parseProductAutoFillJson,
  parseProductsCsv,
  type EditorAutoFillState,
} from "@/lib/product-import";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockRevalidateTag = vi.fn();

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

function buildBaseEditorState(): EditorAutoFillState {
  return {
    slug: "existing-sweater",
    nameEn: "Existing Sweater",
    nameAr: "كنزة حالية",
    descriptionEn: "",
    descriptionAr: "",
    category: "clothing",
    petTypes: ["dog"],
    priceStr: "5.000",
    salePriceStr: "",
    keySpecEn: "",
    keySpecAr: "",
    highlightsRows: [],
    materialsEn: "",
    materialsAr: "",
    careEn: "",
    careAr: "",
    expressEligible: false,
    isSubscribable: false,
    subscriptionDiscountStr: "",
    bundleSpotlight: false,
    tagsText: "",
    variants: [
      {
        id: "11111111-1111-4111-8111-111111111101",
        size: "S",
        color_name: "Black",
        color_hex: "#1B1B1B",
        stock_qty: 4,
        sku: "EXISTING-S-BLK",
        low_stock_threshold: 3,
      },
    ],
  };
}

describe("Shared Product Import — JSON Auto-Fill Normalization", () => {
  it("parses plain JSON, markdown ```json fences, BOM, trailing commas, and smart quotes", () => {
    const rawWithMess =
      "\uFEFF```json\n" +
      `{
        “name_en”: “Winter Fleece Coat”,
        “name_ar”: “معطف شتوي دافئ”,
        “category”: “Clothing & Winter Wear”,
        “pet_type”: “dog|cat”,
        “price_kwd”: “6,500 KWD”,
        “sale_price_kwd”: 5.25,
        “highlights_en”: [“Soft lining”, “Machine washable”,],
        “variants”: [
          {
            “size”: “m”,
            “color_name_en”: “Caramel”,
            “color_hex”: “#c9a”,
            “stock_qty”: “12”,
          },
        ],
      }` +
      "\n```";

    const res = parseProductAutoFillJson(rawWithMess, {
      currentCategory: "clothing",
      currentSlug: "",
      currentNameEn: "",
      currentPriceKwd: null,
    });

    expect(res.errors).toEqual([]);
    expect(res.fields.name_en).toBe("Winter Fleece Coat");
    expect(res.fields.name_ar).toBe("معطف شتوي دافئ");
    expect(res.fields.category).toBe("clothing");
    expect(res.fields.pet_types).toEqual(["dog", "cat"]);
    expect(res.fields.price_kwd).toBe(6.5);
    expect(res.fields.sale_price_kwd).toBe(5.25);
    expect(res.fields.highlights_en).toEqual(["Soft lining", "Machine washable"]);
    expect(res.fields.variants?.[0]?.size).toBe("M");
    expect(res.fields.variants?.[0]?.color_hex).toBe("#CC99AA");
    expect(res.fields.variants?.[0]?.stock_qty).toBe(12);
    expect(res.fields.variants?.[0]?.sku).toMatch(/M-CARAMEL$/);
  });

  it("handles aliases, invalid enums, unknown keys, color_name_ar warning & HTML stripping", () => {
    const badEnum = parseProductAutoFillJson(
      JSON.stringify({
        name_en: "<b>Bold</b> Toy",
        category: "spaceships",
        pet_type: "Dogs",
        unknown_extra_field: "ignored",
        variants: [{ size: "One Size", color_name_ar: "أزرق", color_hex: "#112233" }],
      }),
      {
        currentCategory: "toys",
        currentSlug: "bold-toy",
        currentNameEn: "Bold Toy",
        currentPriceKwd: 3.0,
      },
    );

    expect(badEnum.fields.name_en).toBe("Bold Toy");
    expect(badEnum.errors.some((e) => e.path === "category")).toBe(true);
    expect(badEnum.warnings.some((w) => w.path === "unknown_extra_field")).toBe(true);
    expect(badEnum.warnings.some((w) => w.path === "variants[0].color_name_ar")).toBe(true);
    expect(badEnum.warnings.some((w) => w.path === "name_en" && w.message.includes("HTML"))).toBe(
      true,
    );
    expect(badEnum.fields.pet_types).toEqual(["dog"]);
  });

  it("supports partial JSON, fill-empty-only vs overwrite, and merges variants by SKU on edit", () => {
    const partial = parseProductAutoFillJson(
      JSON.stringify({
        name_en: "Overwritten Title",
        description_en: "Cozy breathable lining",
        sale_price_kwd: 3.75,
        variants: [
          {
            size: "S",
            color_name_en: "Black",
            color_hex: "#1B1B1B",
            sku: "EXISTING-S-BLK",
            stock_qty: 19,
          },
          {
            size: "M",
            color_name_en: "Rose",
            color_hex: "#D89AA5",
            stock_qty: 7,
          },
        ],
      }),
      {
        currentCategory: "clothing",
        currentSlug: "existing-sweater",
        currentNameEn: "Existing Sweater",
        currentPriceKwd: 5.0,
      },
    );

    expect(partial.errors).toEqual([]);
    expect(Array.from(partial.presentKeys)).toEqual([
      "name_en",
      "description_en",
      "sale_price_kwd",
      "variants",
    ]);

    const current = buildBaseEditorState();
    const fillEmptyRes = applyAutoFillToEditorState(current, partial, {
      editorMode: "edit",
      overwriteExisting: false,
    });

    // Empty fields filled; non-empty nameEn preserved
    expect(fillEmptyRes.next.nameEn).toBe("Existing Sweater");
    expect(fillEmptyRes.next.descriptionEn).toBe("Cozy breathable lining");
    expect(fillEmptyRes.next.salePriceStr).toBe("3.750");
    // Merged by SKU & new variant appended without deleting existing
    expect(fillEmptyRes.next.variants).toHaveLength(2);
    expect(fillEmptyRes.next.variants[0]?.stock_qty).toBe(19);
    expect(fillEmptyRes.next.variants[0]?.id).toBe("11111111-1111-4111-8111-111111111101");
    expect(fillEmptyRes.next.variants[1]?.size).toBe("M");

    const overwriteRes = applyAutoFillToEditorState(current, partial, {
      editorMode: "edit",
      overwriteExisting: true,
    });
    expect(overwriteRes.next.nameEn).toBe("Overwritten Title");
  });
});

describe("Shared Product Import — Bulk CSV Parsing & Grouping", () => {
  const HEADER_COLS = [
    "slug",
    "name_en",
    "name_ar",
    "category",
    "pet_types",
    "price_kwd",
    "sale_price_kwd",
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
    "stock_qty",
    "variant_price_kwd",
    "variant_sale_price_kwd",
  ] as const;

  const HEADER = HEADER_COLS.join(",");

  function buildRow(values: Partial<Record<(typeof HEADER_COLS)[number], string>>, delim = ","): string {
    return HEADER_COLS.map((col) => {
      const val = values[col] ?? "";
      if (val.includes(delim) || val.includes('"') || val.includes("\n")) {
        return `"${val.replaceAll('"', '""')}"`;
      }
      return val;
    }).join(delim);
  }

  it("handles BOM, quoted commas & newlines, semicolon delimiter, Arabic UTF-8, grouping & conflicts", () => {
    const semiCsv =
      "\uFEFF" +
      HEADER_COLS.join(";") +
      "\n" +
      buildRow(
        {
          slug: "ribbed-knit",
          name_en: "Ribbed, Soft Knit",
          name_ar: "كنزة مضلعة\nناعمة",
          category: "clothing",
          pet_types: "dog|cat",
          price_kwd: "4,900",
          sale_price_kwd: "4,200",
          key_spec_en: "Warm knit",
          key_spec_ar: "حياكة دافئة",
          description_en: "Line 1,\nLine 2",
          description_ar: "وصف عربي",
          highlights_en: "Easy fit|Soft yarn",
          highlights_ar: "مقاس مريح|خيوط ناعمة",
          materials_en: "Acrylic",
          materials_ar: "أكريليك",
          care_en: "Cold wash",
          care_ar: "غسيل بارد",
          express_eligible: "true",
          is_subscribable: "no",
          variant_size: "S",
          color_name_en: "Cream",
          color_hex: "#FAF6F0",
          stock_qty: "10",
        },
        ";",
      ) +
      "\n" +
      buildRow(
        {
          slug: "ribbed-knit",
          name_en: "Different Name Conflict",
          name_ar: "كنزة مضلعة\nناعمة",
          category: "clothing",
          pet_types: "dog|cat",
          price_kwd: "4,900",
          variant_size: "M",
          color_name_en: "Pink",
          color_hex: "#f2a",
          stock_qty: "5",
        },
        ";",
      );

    const parsed = parseProductsCsv(semiCsv);
    expect(parsed.detectedDelimiter).toBe(";");
    expect(parsed.errors).toEqual([]);
    expect(parsed.groups).toHaveLength(1);
    const grp = parsed.groups[0]!;
    expect(grp.errors).toEqual([]);
    expect(grp.product?.name_en).toBe("Ribbed, Soft Knit");
    expect(grp.product?.name_ar).toContain("كنزة مضلعة");
    expect(grp.product?.price_kwd).toBe(4.9);
    expect(grp.product?.sale_price_kwd).toBe(4.2);
    expect(grp.variants).toHaveLength(2);
    expect(grp.variants[1]?.color_hex).toBe("#FF22AA");
    expect(grp.warnings.some((w) => w.path === "name_en" && w.row === 3)).toBe(true);
  });

  it("rejects duplicate SKUs in file, bad hex, sale >= price, > 500 rows, and > 1 MB", () => {
    const dupBadCsv =
      HEADER +
      "\n" +
      buildRow({
        slug: "p1",
        name_en: "Coat One",
        name_ar: "معطف واحد",
        category: "clothing",
        pet_types: "dog",
        price_kwd: "5.000",
        sale_price_kwd: "6.000",
        variant_size: "S",
        color_name_en: "Black",
        color_hex: "#BADHEX",
        sku: "DUP-SKU",
        stock_qty: "5",
      }) +
      "\n" +
      buildRow({
        slug: "p2",
        name_en: "Coat Two",
        name_ar: "معطف ثاني",
        category: "clothing",
        pet_types: "cat",
        price_kwd: "5.000",
        variant_size: "M",
        color_name_en: "White",
        color_hex: "#FFFFFF",
        sku: "DUP-SKU",
        stock_qty: "3",
      }) +
      "\n" +
      buildRow({
        slug: "p3",
        name_en: "Coat Three",
        name_ar: "معطف ثالث",
        category: "clothing",
        pet_types: "dog",
        price_kwd: "5.000",
        variant_size: "L",
        color_name_en: "Brown",
        color_hex: "#3B2318",
        sku: "DUP-SKU",
        stock_qty: "4",
      });

    const res = parseProductsCsv(dupBadCsv);
    const errs = res.groups.flatMap((g) => g.errors);
    expect(errs.some((e) => e.path === "sale_price_kwd" && e.row === 2)).toBe(true);
    expect(errs.some((e) => e.path === "variant.color_hex" && e.row === 2)).toBe(true);
    expect(errs.some((e) => e.path === "sku" && e.row === 4)).toBe(true);

    // Over 500 rows
    const over500 =
      HEADER +
      "\n" +
      Array.from({ length: 501 }, (_, i) =>
        buildRow({
          slug: `s-${i}`,
          name_en: "Name",
          name_ar: "اسم",
          category: "toys",
          pet_types: "dog",
          price_kwd: "2.000",
          variant_size: "One Size",
          color_name_en: "Red",
          color_hex: "#FF0000",
          stock_qty: "2",
        }),
      ).join("\n");
    const over500Res = parseProductsCsv(over500);
    expect(over500Res.errors.some((e) => e.message.includes("500 rows"))).toBe(true);

    // Over 1 MB
    const over1Mb = "a".repeat(1_048_600);
    const over1MbRes = parseProductsCsv(over1Mb);
    expect(over1MbRes.errors.some((e) => e.message.includes("1 MB"))).toBe(true);
  });
});

describe("Bulk CSV Import API Route, Auth, Origin, DB Constraints & 0015 SQL", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  const ROUTE_COLS = [
    "slug",
    "name_en",
    "name_ar",
    "category",
    "pet_types",
    "price_kwd",
    "sale_price_kwd",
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
    "stock_qty",
    "variant_price_kwd",
    "variant_sale_price_kwd",
  ] as const;

  const makeRouteRow = (values: Partial<Record<(typeof ROUTE_COLS)[number], string>>) =>
    ROUTE_COLS.map((c) => values[c] ?? "").join(",");

  const VALID_CSV =
    ROUTE_COLS.join(",") +
    "\n" +
    makeRouteRow({
      slug: "new-coat",
      name_en: "New Coat",
      name_ar: "معطف جديد",
      category: "clothing",
      pet_types: "dog",
      price_kwd: "7.500",
      variant_size: "S",
      color_name_en: "Cream",
      color_hex: "#FAF6F0",
      sku: "NEW-COAT-S",
      stock_qty: "5",
    }) +
    "\n" +
    makeRouteRow({
      slug: "live-item",
      name_en: "Live Item",
      name_ar: "منتج حي",
      category: "clothing",
      pet_types: "dog",
      price_kwd: "5.000",
      variant_size: "M",
      color_name_en: "Black",
      color_hex: "#111111",
      sku: "LIVE-ITEM-M",
      stock_qty: "3",
    });

  it("enforces 401 anonymous, 403 non-admin, 403 origin mismatch, and 200 admin skipping existing slug", async () => {
    const { POST } = await import("@/app/api/admin/products/bulk-import/route");

    // 1. Anonymous -> 401
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const anonRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ csvText: VALID_CSV }),
      }),
    );
    expect(anonRes.status).toBe(401);

    // 2. Customer (non-admin) -> 403
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "u-cust", app_metadata: { role: "customer" } } },
      error: null,
    });
    const custRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ csvText: VALID_CSV }),
      }),
    );
    expect(custRes.status).toBe(403);

    // 3. Mismatched Origin -> 403
    const evilRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example.com" },
        body: JSON.stringify({ csvText: VALID_CSV }),
      }),
    );
    expect(evilRes.status).toBe(403);

    // 4. Admin -> skips existing live slug, rejects DB duplicate SKU or runs atomic RPC & revalidates
    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: "live-1", slug: "live-item", is_active: true }],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      };
    });

    mockRpc.mockResolvedValueOnce({
      data: {
        created_products: 1,
        updated_products: 0,
        created_variants: 1,
        skipped_slugs: [],
        results: [{ slug: "new-coat", status: "created", variant_count: 1, reason: null }],
      },
      error: null,
    });

    const okRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ csvText: VALID_CSV, updateExistingDrafts: false }),
      }),
    );
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as {
      created_products: number;
      created_variants: number;
      skipped_rows: Array<{ row: number; slug: string }>;
    };
    expect(json.created_products).toBe(1);
    expect(json.created_variants).toBe(1);
    expect(json.skipped_rows).toHaveLength(1);
    expect(json.skipped_rows[0]?.slug).toBe("live-item");
    expect(mockRpc).toHaveBeenCalledWith("admin_bulk_import_products", {
      payload: expect.objectContaining({
        update_existing_drafts: false,
      }),
    });
    expect(mockRevalidateTag).toHaveBeenCalledWith("catalog-counts", "max");
    expect(mockRevalidateTag).toHaveBeenCalledWith("collection-counts", "max");
  });

  it("aborts batch with zero RPC writes when a DB variant SKU already exists (rollback behavior)", async () => {
    const { POST } = await import("@/app/api/admin/products/bulk-import/route");

    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({
            data: [{ sku: "NEW-COAT-S", product_id: "other-prod-uuid" }],
            error: null,
          }),
        }),
      };
    });

    const dupDbRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ csvText: VALID_CSV }),
      }),
    );

    expect(dupDbRes.status).toBe(400);
    const errJson = (await dupDbRes.json()) as {
      created_products: number;
      errors: Array<{ path: string; row?: number }>;
    };
    expect(errJson.created_products).toBe(0);
    expect(errJson.errors[0]?.path).toBe("sku");
    expect(errJson.errors[0]?.row).toBe(2);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("verifies 0015_admin_bulk_import.sql RPC security, transactionality, and draft defaults", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0015_admin_bulk_import.sql"),
      "utf8",
    );

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.admin_bulk_import_products(payload jsonb)");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("IF NOT public.is_admin() THEN");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.admin_bulk_import_products(jsonb) FROM PUBLIC");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.admin_bulk_import_products(jsonb) FROM anon");
    expect(sql).toContain("'{}'::jsonb");
    expect(sql).toContain("is_active");
    expect(sql).toContain("v_existing.is_active = true");
  });
});
