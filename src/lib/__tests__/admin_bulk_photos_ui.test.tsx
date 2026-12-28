// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductWithVariants } from "@/types/db";

const mockStorageUpload = vi.fn();
const mockGetPublicUrl = vi.fn();
const mockCompressProductImage = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) =>
    React.createElement("img", { alt, src }),
}));

vi.mock("@/lib/admin/image-pipeline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/image-pipeline")>();
  return {
    ...actual,
    compressProductImageFile: (...args: unknown[]) => mockCompressProductImage(...args),
    readImageDimensions: async () => ({ width: 1000, height: 1000 }),
  };
});

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => null,
  getAdminSupabaseBrowserClient: () => ({
    storage: {
      from: () => ({
        upload: mockStorageUpload,
        getPublicUrl: mockGetPublicUrl,
      }),
    },
  }),
}));

function makeDraft(index: number, overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: `44444444-4444-4444-8444-44444444440${index}`,
    slug: `draft-item-${index}`,
    name_en: `Draft Item ${index}`,
    name_ar: `مسودة ${index}`,
    description_en: `Description ${index}`,
    description_ar: `وصف ${index}`,
    category: "clothing",
    pet_types: ["dog"],
    price_kwd: 4.5,
    sale_price_kwd: null,
    sku: `PWV-DRAFT-${index}`,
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
        id: `55555555-5555-4555-8555-55555555550${index}`,
        product_id: `44444444-4444-4444-8444-44444444440${index}`,
        size: "M",
        color_name: "Black",
        color_hex: "#1B1B1B",
        stock_qty: 5,
        sku: `PWV-DRAFT-${index}-M`,
        low_stock_threshold: 3,
      },
    ],
    product_media: [],
    ...overrides,
  };
}

describe("BulkPhotoImportClient UI Integration", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("matches dropped files to 2 drafts, uploads directly to storage, commits metadata once per product, and publishes selected", async () => {
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:mock-preview");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-preview");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }

    const { BulkPhotoImportClient } = await import("@/components/admin/BulkPhotoImportClient");

    const d1 = makeDraft(1);
    const d2 = makeDraft(2, { description_ar: "" }); // Not eligible for publish due to missing Arabic description

    mockCompressProductImage.mockImplementation(async (file: File, opts: { slotName: string }) => ({
      ok: true,
      file: new File(["webp"], `${opts.slotName}.webp`, { type: "image/webp" }),
      originalBytes: file.size,
      compressedBytes: 256,
    }));

    mockStorageUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockImplementation((storagePath: string) => ({
      data: {
        publicUrl: `https://test-project.supabase.co/storage/v1/object/public/product-images/${storagePath}`,
      },
    }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.includes("/api/admin/products/bulk-photos")) {
        const pid = String(parsedBody.productId);
        return new Response(
          JSON.stringify({
            ok: true,
            productId: pid,
            images: {
              main: `https://test-project.supabase.co/storage/v1/object/public/product-images/products/${pid}/main-1.webp`,
            },
            product_media: [],
            appliedSlots: ["main", "front"],
            skippedSlots: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/admin/products/bulk-publish")) {
        return new Response(
          JSON.stringify({
            ok: true,
            published: [{ id: d1.id, slug: d1.slug, name_en: d1.name_en }],
            ineligible: [
              {
                id: d2.id,
                slug: d2.slug,
                name_en: d2.name_en,
                reasons: ["Missing Arabic description (description_ar)"],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(React.createElement(BulkPhotoImportClient, { initialProducts: [d1, d2] }));

    const fileInput = screen.getByTestId("bulk-photo-files-input") as HTMLInputElement;
    const files = [
      new File(["aaaa"], "draft-item-1__main.jpg", { type: "image/jpeg" }),
      new File(["bbbb"], "draft-item-1__front.jpg", { type: "image/jpeg" }),
      new File(["cccc"], "draft-item-2__main.jpg", { type: "image/jpeg" }),
      new File(["dddd"], "unknown-slug__main.jpg", { type: "image/jpeg" }),
    ];

    fireEvent.change(fileInput, { target: { files } });

    expect(screen.getByTestId("photo-matrix-row-draft-item-1")).toBeTruthy();
    expect(screen.getByTestId("photo-matrix-row-draft-item-2")).toBeTruthy();
    expect(screen.getByTestId("unmatched-files-list").textContent).toContain("unknown-slug__main.jpg");

    fireEvent.click(screen.getByTestId("upload-all-photos-btn"));

    await waitFor(() => {
      expect(mockStorageUpload).toHaveBeenCalledTimes(3);
    });

    // Should commit metadata ONCE per product (2 products)
    const bulkPhotoCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/api/admin/products/bulk-photos"),
    );
    expect(bulkPhotoCalls).toHaveLength(2);

    // Click Publish Selected -> draft-1 goes Active, draft-2 reports missing description_ar
    fireEvent.click(screen.getByTestId("publish-selected-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("publish-ineligible-report").textContent).toContain(
        "Missing Arabic description",
      );
    });
  }, 15_000);
});
