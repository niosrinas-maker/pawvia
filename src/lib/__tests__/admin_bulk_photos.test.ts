// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDefaultPhotoAlt,
  classifyPhotoDropBatch,
  evaluatePublishEligibility,
  matchVariantColorForProduct,
  mergeProductPhotos,
  parseProductPhotoFilename,
} from "@/lib/product-import";
import type { ProductWithVariants } from "@/types/db";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRevalidateTag = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSessionServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  }),
}));

vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
}));

function makeTestProduct(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "cozy-ribbed-knit-sweater",
    name_en: "Cozy Ribbed Knit Sweater",
    name_ar: "كنزة مضلعة دافئة",
    description_en: "Soft winter sweater",
    description_ar: "كنزة شتوية ناعمة ومريحة للحيوانات الأليفة",
    category: "clothing",
    pet_types: ["dog"],
    price_kwd: 5.5,
    sale_price_kwd: null,
    sku: "PWV-COZY-KNIT",
    images: { main: "placeholder://clothing" },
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
    is_active: false,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    product_variants: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        product_id: "11111111-1111-4111-8111-111111111111",
        size: "M",
        color_name: "Rose Pink",
        color_hex: "#D89AA5",
        stock_qty: 8,
        sku: "PWV-COZY-KNIT-M-ROSE",
        low_stock_threshold: 3,
      },
    ],
    product_media: [],
    ...overrides,
  };
}

describe("Bulk Photo Filename Parser & Color Matcher", () => {
  it("parses hyphenated slugs, uppercase extensions, spaces around __, and multi-index slots", () => {
    const basic = parseProductPhotoFilename("nordic-fair-isle-knit-sweater__main.jpg");
    expect(basic.ok).toBe(true);
    if (basic.ok) {
      expect(basic.slug).toBe("nordic-fair-isle-knit-sweater");
      expect(basic.colorNameRaw).toBeNull();
      expect(basic.slotKind).toBe("main");
      expect(basic.canonicalSlot).toBe("main");
    }

    const spacedUpper = parseProductPhotoFilename(
      "Nordic-Fair-Isle __ Rose-Pink __ LIFESTYLE-2 .WEBP",
    );
    expect(spacedUpper.ok).toBe(true);
    if (spacedUpper.ok) {
      expect(spacedUpper.slug).toBe("nordic-fair-isle");
      expect(spacedUpper.colorNameRaw).toBe("Rose-Pink");
      expect(spacedUpper.slotKind).toBe("lifestyle");
      expect(spacedUpper.slotIndex).toBe(2);
      expect(spacedUpper.canonicalSlot).toBe("lifestyle-2");
    }

    const macro = parseProductPhotoFilename("coat__macro-1.png");
    expect(macro.ok).toBe(true);
    if (macro.ok) {
      expect(macro.slotKind).toBe("macro");
      expect(macro.canonicalSlot).toBe("macro-1");
    }

    const detail = parseProductPhotoFilename("coat__detail-3.jpeg");
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.slotKind).toBe("detail");
      expect(detail.canonicalSlot).toBe("detail-3");
    }
  });

  it("rejects missing slots, unknown slots, invalid extensions, and parses unindexed lifestyle", () => {
    expect(parseProductPhotoFilename("no-double-underscore.jpg").ok).toBe(false);
    expect(parseProductPhotoFilename("coat__.jpg").ok).toBe(false);
    expect(parseProductPhotoFilename("coat__hero.jpg").ok).toBe(false);
    expect(parseProductPhotoFilename("coat__lifestyle.jpg").ok).toBe(true);
    expect(parseProductPhotoFilename("coat__lifestyle-0.jpg").ok).toBe(false);
    expect(parseProductPhotoFilename("coat__main.gif").ok).toBe(false);
    expect(parseProductPhotoFilename("coat__a__b__main.jpg").ok).toBe(false);
  });

  it("links matching variant swatch color and emits warning when color does not match", () => {
    const product = makeTestProduct();
    const matched = matchVariantColorForProduct(product, "rose-pink");
    expect(matched.colorHex).toBe("#D89AA5");
    expect(matched.variantId).toBe("22222222-2222-4222-8222-222222222222");
    expect(matched.warning).toBeNull();

    const unmatched = matchVariantColorForProduct(product, "neon-green");
    expect(unmatched.colorHex).toBeNull();
    expect(unmatched.warning).toContain("did not match any variant swatch");
  });

  it("classifies batches into matched, unmatched, and duplicate slots", () => {
    const p1 = makeTestProduct({ slug: "coat-alpha" });
    const fMain1 = new File(["img1"], "coat-alpha__main.jpg", { type: "image/jpeg" });
    const fMainDup = new File(["img2"], "coat-alpha__MAIN.png", { type: "image/png" });
    const fUnknown = new File(["img3"], "ghost-slug__main.jpg", { type: "image/jpeg" });
    const fBadSlot = new File(["img4"], "coat-alpha__unknown.jpg", { type: "image/jpeg" });

    const res = classifyPhotoDropBatch([fMain1, fMainDup, fUnknown, fBadSlot], [p1]);
    expect(res.matched).toHaveLength(1);
    expect(res.duplicates).toHaveLength(1);
    expect(res.duplicates[0]?.keptFileName).toBe("coat-alpha__main.jpg");
    expect(res.unmatched).toHaveLength(2);
  });
});

describe("Photo Merge Logic & Publish Eligibility", () => {
  it("preserves existing photos when replaceExisting=false, fills placeholders, and promotes front->main", () => {
    const alt = buildDefaultPhotoAlt(
      { name_en: "Winter Coat", name_ar: "معطف شتوي" },
      "front",
      null,
    );
    expect(alt.alt_en).toContain("Winter Coat");
    expect(alt.alt_en).toContain("Front View");

    // 1. Existing real front & lifestyle preserved when replaceExisting=false; missing main filled by front fallback
    const mergeNoReplace = mergeProductPhotos({
      existingImages: {
        main: "placeholder://clothing",
        front: "https://cdn.example.com/old-front.webp",
        lifestyle: ["https://cdn.example.com/old-l1.webp"],
      },
      existingMedia: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          product_id: "11111111-1111-4111-8111-111111111111",
          kind: "spin_frame",
          url: "https://cdn.example.com/spin-1.webp",
          alt_en: "Frame 1",
          alt_ar: "إطار ١",
          color_hex: null,
          variant_id: null,
          sort_order: 0,
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      incoming: [
        {
          slot: "front",
          slotKind: "front",
          slotIndex: null,
          url: "https://cdn.example.com/new-front.webp",
          alt_en: alt.alt_en,
          alt_ar: alt.alt_ar,
          color_hex: null,
          variant_id: null,
        },
        {
          slot: "side",
          slotKind: "side",
          slotIndex: null,
          url: "https://cdn.example.com/new-side.webp",
          alt_en: "Winter Coat — Side View",
          alt_ar: "معطف شتوي — منظر جانبي",
          color_hex: null,
          variant_id: null,
        },
        {
          slot: "macro-1",
          slotKind: "macro",
          slotIndex: 1,
          url: "https://cdn.example.com/new-macro.webp",
          alt_en: "Winter Coat — Fabric Close-up 1",
          alt_ar: "معطف شتوي — تفاصيل القماش 1",
          color_hex: "#D89AA5",
          variant_id: null,
        },
      ],
      replaceExisting: false,
    });

    expect(mergeNoReplace.skippedSlots).toEqual(["front"]);
    expect(mergeNoReplace.nextImages.front).toBe("https://cdn.example.com/old-front.webp");
    expect(mergeNoReplace.nextImages.main).toBe("https://cdn.example.com/old-front.webp");
    expect(mergeNoReplace.usedFrontAsMain).toBe(true);
    expect(mergeNoReplace.nextImages.side).toBe("https://cdn.example.com/new-side.webp");
    expect(mergeNoReplace.nextImages.lifestyle).toEqual(["https://cdn.example.com/old-l1.webp"]);
    // Existing spin frame untouched alongside newly merged macro
    expect(mergeNoReplace.nextMedia.some((m) => m.kind === "spin_frame")).toBe(true);
    expect(mergeNoReplace.nextMedia.some((m) => m.kind === "macro" && m.color_hex === "#D89AA5")).toBe(
      true,
    );

    // 2. replaceExisting=true overwrites front cleanly
    const mergeReplace = mergeProductPhotos({
      existingImages: {
        main: "https://cdn.example.com/old-main.webp",
        front: "https://cdn.example.com/old-front.webp",
      },
      existingMedia: [],
      incoming: [
        {
          slot: "front",
          slotKind: "front",
          slotIndex: null,
          url: "https://cdn.example.com/replaced-front.webp",
          alt_en: alt.alt_en,
          alt_ar: alt.alt_ar,
          color_hex: null,
          variant_id: null,
        },
      ],
      replaceExisting: true,
    });
    expect(mergeReplace.nextImages.front).toBe("https://cdn.example.com/replaced-front.webp");
    expect(mergeReplace.nextImages.main).toBe("https://cdn.example.com/old-main.webp");
  });

  it("validates publish eligibility rules strictly", () => {
    const ready = makeTestProduct({
      images: { main: "https://cdn.example.com/main.webp" },
    });
    expect(evaluatePublishEligibility(ready)).toEqual({ eligible: true, reasons: [] });

    const badAll = makeTestProduct({
      images: { main: "placeholder://clothing" },
      name_ar: "",
      description_ar: "   ",
      product_variants: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          product_id: "11111111-1111-4111-8111-111111111111",
          size: "M",
          color_name: "Black",
          color_hex: "#1B1B1B",
          stock_qty: 0,
          sku: "ZERO-STOCK",
          low_stock_threshold: 3,
        },
      ],
    });
    const res = evaluatePublishEligibility(badAll);
    expect(res.eligible).toBe(false);
    expect(res.reasons).toHaveLength(4);
  });
});

describe("Bulk Photos & Bulk Publish API Routes Security & Behavior", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("enforces 401/403 and merges uploaded storage URLs cleanly in /api/admin/products/bulk-photos", async () => {
    const { POST } = await import("@/app/api/admin/products/bulk-photos/route");

    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const anonRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-photos", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({}),
      }),
    );
    expect(anonRes.status).toBe(401);

    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });

    const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : "https://test-project.supabase.co";
    const uploadedMainUrl = `${supabaseOrigin}/storage/v1/object/public/product-images/products/11111111-1111-4111-8111-111111111111/main-123.webp`;

    const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const mockUpsertMedia = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockImplementation((table: string) => {
      if (table === "products") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "11111111-1111-4111-8111-111111111111",
                  images: { main: "placeholder://clothing" },
                  product_media: [],
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: mockUpdateEq,
          }),
        };
      }
      return {
        upsert: mockUpsertMedia,
      };
    });

    const okRes = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-photos", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({
          productId: "11111111-1111-4111-8111-111111111111",
          replaceExisting: false,
          photos: [
            {
              slot: "main",
              slotKind: "main",
              slotIndex: null,
              url: uploadedMainUrl,
              alt_en: "Coat — Main Studio",
              alt_ar: "معطف — الصورة الرئيسية",
              color_hex: null,
              variant_id: null,
            },
          ],
        }),
      }),
    );

    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { ok: boolean; appliedSlots: string[] };
    expect(json.ok).toBe(true);
    expect(json.appliedSlots).toEqual(["main"]);
    expect(mockUpdateEq).toHaveBeenCalled();
    expect(mockRevalidateTag).toHaveBeenCalledWith("catalog-counts", "max");
    expect(mockRevalidateTag).toHaveBeenCalledWith("collection-counts", "max");
  });

  it("publishes only eligible products and lists ineligible reasons in /api/admin/products/bulk-publish", async () => {
    const { POST } = await import("@/app/api/admin/products/bulk-publish/route");

    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
      error: null,
    });

    const readyProd = makeTestProduct({
      id: "11111111-1111-4111-8111-111111111111",
      slug: "ready-draft",
      images: { main: "https://cdn.example.com/ready.webp" },
    });
    const blockedProd = makeTestProduct({
      id: "33333333-3333-4333-8333-333333333333",
      slug: "blocked-draft",
      name_ar: "",
      images: { main: "https://cdn.example.com/blocked.webp" },
    });

    const mockUpdateIn = vi.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation(() => ({
      select: () => ({
        in: async () => ({
          data: [readyProd, blockedProd],
          error: null,
        }),
      }),
      update: () => ({
        in: mockUpdateIn,
      }),
    }));

    const res = await POST(
      new NextRequest("http://localhost:3000/api/admin/products/bulk-publish", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({
          productIds: [readyProd.id, blockedProd.id],
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      published: Array<{ slug: string }>;
      ineligible: Array<{ slug: string; reasons: string[] }>;
    };
    expect(json.published.map((p) => p.slug)).toEqual(["ready-draft"]);
    expect(json.ineligible).toHaveLength(1);
    expect(json.ineligible[0]?.slug).toBe("blocked-draft");
    expect(json.ineligible[0]?.reasons[0]).toContain("Arabic name");
    expect(mockUpdateIn).toHaveBeenCalledWith("id", [readyProd.id]);
    expect(mockRevalidateTag).toHaveBeenCalledWith("catalog-counts", "max");
    expect(mockRevalidateTag).toHaveBeenCalledWith("collection-counts", "max");
  });
});
