import React from "react";
import { renderToString } from "react-dom/server";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { AdminIntlProvider } from "@/components/admin/AdminIntlProvider";
import { AnimationStudioPanel } from "@/components/admin/AnimationStudioPanel";
import { ProductEditorClient } from "@/components/admin/ProductEditorClient";
import type { AnimationPreset } from "@/types/db";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/products/11111111-1111-4111-8111-111111111109",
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
  default: ({
    src,
    alt,
    fill: _fill,
    ...rest
  }: {
    src: string;
    alt: string;
    fill?: boolean;
    [key: string]: unknown;
  }) => {
    void _fill;
    return React.createElement("img", { src, alt, ...rest });
  },
}));

describe("Admin ProductEditorClient & AnimationStudioPanel SSR (with AdminIntlProvider)", () => {
  const ceramicBowl = DEMO_PRODUCTS.find(
    (p) => p.id === "11111111-1111-4111-8111-111111111109",
  )!;

  afterEach(() => {
    cleanup();
  });

  it("throws missing NextIntlClientProvider error when ProductEditorClient is server-rendered without AdminIntlProvider", () => {
    expect(() =>
      renderToString(
        <ProductEditorClient mode="edit" initialProduct={ceramicBowl} otherProducts={[]} />,
      ),
    ).toThrow(/NextIntlClientProvider/);
  });

  it("server-renders ProductEditorClient (mode='create') inside AdminIntlProvider without throwing", () => {
    const html = renderToString(
      <AdminIntlProvider>
        <ProductEditorClient mode="create" otherProducts={[]} />
      </AdminIntlProvider>,
    );
    expect(html).toContain("Create Product");
    expect(html).toContain("Save Product");
    expect(html).toContain("Live Storefront Preview");
  });

  it("server-renders ProductEditorClient (mode='edit') for ceramic-paw-print-bowl inside AdminIntlProvider without throwing", () => {
    const html = renderToString(
      <AdminIntlProvider>
        <ProductEditorClient mode="edit" initialProduct={ceramicBowl} otherProducts={[]} />
      </AdminIntlProvider>,
    );
    expect(html).toContain("Ceramic Paw-Print Bowl");
    expect(html).toContain("Save Product");
    expect(html).toContain("Live Storefront Preview");
  });

  it("server-renders AnimationStudioPanel + real ProductShowcase across interactive presets inside AdminIntlProvider", () => {
    const presets: AnimationPreset[] = [
      "levitation",
      "turntable",
      "tilt_parallax",
      "flip_reveal",
      "sparkle_aura",
    ];
    for (const preset of presets) {
      const cfg = { ...ceramicBowl.animation_config, preset };
      const html = renderToString(
        <AdminIntlProvider>
          <AnimationStudioPanel
            product={{ ...ceramicBowl, animation_config: cfg }}
            config={cfg}
            onChange={() => {}}
          />
        </AdminIntlProvider>,
      );
      expect(html).toContain("Live Storefront Preview");
      expect(html).toContain("Animation Preset");
    }
  });

  it("renders unmocked AnimationStudioPanel interactively in jsdom inside AdminIntlProvider", () => {
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null);
    try {
      render(
        <AdminIntlProvider>
          <AnimationStudioPanel
            product={ceramicBowl}
            config={ceramicBowl.animation_config}
            onChange={() => {}}
          />
        </AdminIntlProvider>,
      );
      expect(screen.getByText("Live Storefront Preview")).toBeTruthy();
      expect(screen.getByText("3D Floating Levitation")).toBeTruthy();
    } finally {
      getContextSpy.mockRestore();
    }
  });
});
