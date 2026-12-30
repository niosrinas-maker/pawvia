// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { computeCountsFromProducts } from "@/lib/supabase/counts";
import type { ProductWithVariants } from "@/types/db";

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

vi.mock("@/components/admin/AnimationStudioPanel", () => ({
  AnimationStudioPanel: () => React.createElement("div", { "data-testid": "mock-anim-studio" }),
}));

vi.mock("@/components/admin/MultiAngleUploader", () => ({
  MultiAngleUploader: ({ images }: { images: { main?: unknown } }) =>
    React.createElement(
      "div",
      { "data-testid": "uploader-main-url" },
      typeof images?.main === "string" ? images.main : "",
    ),
}));

describe("Admin Bulk Import & Paste JSON UI Integration", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("fills ProductEditorClient via Paste JSON Auto-Fill without losing uploaded photos, 3D model, animation config, or active state", async () => {
    const { ProductEditorClient } = await import("@/components/admin/ProductEditorClient");

    const existingProduct: ProductWithVariants = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      slug: "existing-hoodie",
      name_en: "Existing Hoodie",
      name_ar: "هودي حالي",
      description_en: "",
      description_ar: "",
      category: "clothing",
      pet_types: ["dog"],
      price_kwd: 5.5,
      sale_price_kwd: null,
      sku: "PWV-HOODIE",
      images: { main: "https://cdn.example.com/uploaded-main.webp" },
      model_3d_url: "https://cdn.example.com/hoodie.glb",
      animation_config: {
        version: 1,
        preset: "turntable",
        speed: "fast",
        autoPlay: true,
        stage: "soft_pink",
        intensity: 80,
      },
      tags: [],
      bundle_with: [],
      bundle_discount_percent: 15,
      is_new: false,
      is_best_seller: false,
      is_featured: false,
      is_active: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
      product_variants: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          product_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          size: "S",
          color_name: "Black",
          color_hex: "#1B1B1B",
          stock_qty: 4,
          sku: "PWV-HOODIE-S",
          low_stock_threshold: 3,
        },
      ],
    };

    render(
      React.createElement(ProductEditorClient, {
        mode: "edit",
        initialProduct: existingProduct,
        otherProducts: [],
      }),
    );

    expect(screen.getByTestId("uploader-main-url").textContent).toBe(
      "https://cdn.example.com/uploaded-main.webp",
    );

    fireEvent.click(screen.getByTestId("open-paste-json-btn"));
    const textarea = screen.getByTestId("paste-json-textarea");
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify({
          description_en: "Plush brushed lining for cold Kuwait evenings.",
          description_ar: "بطانة دافئة ناعمة لأمسيات الشتاء في الكويت.",
          materials_en: "Cotton fleece",
          variants: [
            {
              size: "M",
              color_name_en: "Rose",
              color_hex: "#D89AA5",
              stock_qty: 9,
            },
          ],
        }),
      },
    });
    fireEvent.click(screen.getByTestId("apply-json-autofill"));

    await waitFor(() => {
      expect(screen.queryByTestId("paste-json-modal")).toBeNull();
    });

    // Empty fields filled
    expect((screen.getByLabelText("English Description") as HTMLTextAreaElement).value).toBe(
      "Plush brushed lining for cold Kuwait evenings.",
    );
    expect((screen.getByLabelText("Materials (EN)") as HTMLTextAreaElement).value).toBe(
      "Cotton fleece",
    );
    // Existing name untouched when overwrite checkbox is unchecked
    expect((screen.getByLabelText("English Name *") as HTMLInputElement).value).toBe(
      "Existing Hoodie",
    );
    // Uploaded photo, 3D model, and Active flag preserved
    expect(screen.getByTestId("uploader-main-url").textContent).toBe(
      "https://cdn.example.com/uploaded-main.webp",
    );
    expect(screen.getByText("https://cdn.example.com/hoodie.glb")).toBeTruthy();
    expect(
      (screen.getByLabelText("Active (Visible)") as HTMLInputElement).checked,
    ).toBe(true);
  }, 15_000);

  it("imports a 3-product CSV, displays 3 Draft · needs photos items, and verifies drafts stay excluded from storefront", async () => {
    const { ProductsListClient } = await import("@/components/admin/ProductsListClient");

    const importedDrafts: ProductWithVariants[] = [1, 2, 3].map((i) => ({
      id: `33333333-3333-4333-8333-33333333330${i}`,
      slug: `csv-draft-${i}`,
      name_en: `CSV Draft Product ${i}`,
      name_ar: `مسودة منتج ${i}`,
      description_en: "",
      description_ar: "",
      category: "clothing",
      pet_types: ["dog"],
      price_kwd: 4.5,
      sale_price_kwd: null,
      sku: `PWV-CSV-DRAFT-${i}`,
      images: {} as ProductWithVariants["images"],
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
      created_at: "2026-12-28T00:00:00Z",
      updated_at: "2026-12-28T00:00:00Z",
      product_variants: [
        {
          id: `44444444-4444-4444-8444-44444444440${i}`,
          product_id: `33333333-3333-4333-8333-33333333330${i}`,
          size: "S",
          color_name: "Cream",
          color_hex: "#FAF6F0",
          stock_qty: 5,
          sku: `CSV-DRAFT-${i}-S`,
          low_stock_threshold: 3,
        },
      ],
    }));

    // Verify drafts NEVER appear on storefront catalog/counts
    expect(filterLaunchProducts(importedDrafts, false)).toHaveLength(0);
    expect(computeCountsFromProducts(importedDrafts).totalActive).toBe(0);

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/bulk-import")) {
        return new Response(
          JSON.stringify({
            created_products: 3,
            created_variants: 3,
            skipped_rows: [],
            errors: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ products: importedDrafts }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(React.createElement(ProductsListClient, { initialProducts: [] }));

    fireEvent.click(screen.getByTestId("open-bulk-csv-btn"));
    const csvContent =
      "slug,name_en,name_ar,category,pet_types,price_kwd,variant_size,color_name_en,color_hex,stock_qty\n" +
      "csv-draft-1,CSV Draft Product 1,مسودة منتج 1,clothing,dog,4.500,S,Cream,#FAF6F0,5\n" +
      "csv-draft-2,CSV Draft Product 2,مسودة منتج 2,clothing,dog,4.500,S,Cream,#FAF6F0,5\n" +
      "csv-draft-3,CSV Draft Product 3,مسودة منتج 3,clothing,dog,4.500,S,Cream,#FAF6F0,5\n";

    const file = new File([csvContent], "drafts.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", {
      value: async () => csvContent,
    });
    fireEvent.change(screen.getByTestId("bulk-csv-file-input"), { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId("bulk-csv-preview")).toBeTruthy();
      expect(screen.getByTestId("submit-bulk-csv").textContent).toContain("Import 3 Products");
    });

    fireEvent.click(screen.getByTestId("submit-bulk-csv"));

    await waitFor(() => {
      expect(screen.getAllByText("Draft · needs photos")).toHaveLength(3);
    });
  });

  it("locks body scroll while BulkCsvImportModal or PasteJsonAutoFillModal is open and uses opaque sticky diff headers", async () => {
    const { BulkCsvImportModal } = await import("@/components/admin/BulkCsvImportModal");
    const { PasteJsonAutoFillModal } = await import("@/components/admin/PasteJsonAutoFillModal");

    document.body.style.overflow = "auto";

    // 1. BulkCsvImportModal scroll lock + sticky opaque thead + flex layout
    const bulkFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          dryRun: true,
          created_products: 0,
          created_variants: 0,
          skipped_rows: [],
          diff_rows: [
            {
              row: 2,
              slug: "demo-coat",
              sku: "DEMO-COAT-S",
              field: "price_kwd",
              oldValue: "4.000",
              newValue: "4.500",
              isRisky: false,
            },
          ],
          errors: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", bulkFetch);

    const { rerender, unmount } = render(
      React.createElement(BulkCsvImportModal, {
        open: true,
        onClose: vi.fn(),
        onImported: vi.fn(),
      }),
    );

    expect(document.body.style.overflow).toBe("hidden");
    const csvCard = screen.getByTestId("bulk-csv-modal");
    expect(csvCard.className).toContain("flex-col");
    expect(csvCard.className).toContain("max-h-[90dvh]");
    expect(csvCard.className).toContain("overflow-hidden");

    const csvContent =
      "slug,name_en,name_ar,category,pet_types,price_kwd,variant_size,color_name_en,color_hex,stock_qty\n" +
      "demo-coat,Demo Coat,معطف تجريبي,clothing,dog,4.500,S,Cream,#FAF6F0,5\n";
    const file = new File([csvContent], "diff.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => csvContent });
    fireEvent.change(screen.getByTestId("bulk-csv-file-input"), { target: { files: [file] } });

    await waitFor(() => {
      const diffTable = screen.getByTestId("bulk-csv-diff-table");
      const thead = diffTable.querySelector("thead");
      expect(thead?.className).toContain("sticky");
      expect(thead?.className).toContain("top-0");
      expect(thead?.className).toContain("z-10");
      expect(thead?.className).toContain("bg-[#FAF6F0]");
    });

    rerender(
      React.createElement(BulkCsvImportModal, {
        open: false,
        onClose: vi.fn(),
        onImported: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(document.body.style.overflow).toBe("auto");
    });
    unmount();

    // 2. PasteJsonAutoFillModal scroll lock + unmount cleanup
    const jsonRender = render(
      React.createElement(PasteJsonAutoFillModal, {
        open: true,
        onClose: vi.fn(),
        editorMode: "create",
        currentState: {
          slug: "",
          nameEn: "",
          nameAr: "",
          descriptionEn: "",
          descriptionAr: "",
          category: "clothing",
          petTypes: ["dog"],
          priceStr: "",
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
          variants: [],
        },
        onApply: vi.fn(),
      }),
    );

    expect(document.body.style.overflow).toBe("hidden");
    const jsonCard = screen.getByTestId("paste-json-modal");
    expect(jsonCard.className).toContain("flex-col");
    expect(jsonCard.className).toContain("max-h-[90dvh]");
    jsonRender.unmount();
    expect(document.body.style.overflow).toBe("auto");
  });

  it("renders the real unmocked AnimationStudioPanel inside AdminIntlProvider without missing-intl errors", async () => {
    const { AdminIntlProvider } = await import("@/components/admin/AdminIntlProvider");
    const { DEMO_PRODUCTS } = await import("@/lib/demo-data");
    const actualStudio = await vi.importActual<
      typeof import("@/components/admin/AnimationStudioPanel")
    >("@/components/admin/AnimationStudioPanel");
    const product = DEMO_PRODUCTS[0]!;

    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null);
    try {
      render(
        React.createElement(
          AdminIntlProvider,
          null,
          React.createElement(actualStudio.AnimationStudioPanel, {
            product,
            config: product.animation_config,
            onChange: vi.fn(),
          }),
        ),
      );

      expect(screen.getByText("Live Storefront Preview")).toBeTruthy();
      expect(screen.getByText("Animation Preset")).toBeTruthy();
    } finally {
      getContextSpy.mockRestore();
    }
  });
});
