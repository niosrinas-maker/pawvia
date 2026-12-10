import { describe, expect, it } from "vitest";
import {
  animationConfigSchema,
  DEFAULT_ANIMATION_CONFIG,
  parseAnimationConfig,
  productFormSchema,
  slugifyProductName,
} from "@/lib/admin/schemas";
import { validateImageUpload, validateModelUpload } from "@/lib/admin/upload-validation";
import { isAdminJwtUser } from "@/lib/supabase/admin";

describe("animationConfigSchema & parseAnimationConfig", () => {
  it("validates and round-trips valid animation configs", () => {
    const valid = {
      version: 1 as const,
      preset: "sparkle_aura" as const,
      speed: "fast" as const,
      autoPlay: false,
      stage: "soft_pink" as const,
      intensity: 85,
    };
    expect(animationConfigSchema.parse(valid)).toEqual(valid);
    expect(parseAnimationConfig(valid)).toEqual(valid);
  });

  it("falls back safely to default config on unknown or malformed values", () => {
    expect(parseAnimationConfig({ preset: "unknown_preset" })).toEqual(DEFAULT_ANIMATION_CONFIG);
    expect(parseAnimationConfig(null)).toEqual(DEFAULT_ANIMATION_CONFIG);
  });
});

describe("productFormSchema", () => {
  const baseProduct = {
    id: "11111111-1111-4111-8111-111111111101",
    slug: "cozy-knit-sweater",
    name_en: "Cozy Knit Sweater",
    name_ar: "كنزة دافئة",
    description_en: "Soft knit",
    description_ar: "كنزة ناعمة",
    category: "clothing" as const,
    pet_types: ["dog" as const],
    price_kwd: 5.5,
    sale_price_kwd: 4.5,
    sku: "PWV-001",
    images: { main: "/demo/nordic-black-2angles.jpg" },
    model_3d_url: null,
    animation_config: DEFAULT_ANIMATION_CONFIG,
    tags: ["winter"],
    bundle_with: [],
    bundle_discount_percent: 15,
    is_new: true,
    is_best_seller: false,
    is_featured: true,
    is_active: true,
    variants: [
      {
        size: "S" as const,
        color_name: "Black",
        color_hex: "#1B1B1B",
        stock_qty: 5,
        sku: "PWV-001-S",
        low_stock_threshold: 3,
      },
    ],
  };

  it("accepts valid product with sale_price < price", () => {
    expect(productFormSchema.safeParse(baseProduct).success).toBe(true);
  });

  it("rejects sale_price >= price_kwd", () => {
    const invalid = { ...baseProduct, sale_price_kwd: 5.5 };
    const res = productFormSchema.safeParse(invalid);
    expect(res.success).toBe(false);
  });
});

describe("upload validation & admin role helpers", () => {
  it("validates image and 3D model extensions/sizes", () => {
    expect(
      validateImageUpload({ name: "photo.jpg", type: "image/jpeg", size: 1024 * 500 }, "raw").ok,
    ).toBe(true);
    expect(
      validateImageUpload({ name: "evil.svg", type: "image/svg+xml", size: 1024 }, "raw").ok,
    ).toBe(false);
    expect(
      validateModelUpload({ name: "collar.glb", type: "model/gltf-binary", size: 2_000_000 }).ok,
    ).toBe(true);
    expect(
      validateModelUpload({ name: "huge.glb", type: "model/gltf-binary", size: 18_000_000 }).ok,
    ).toBe(false);
  });

  it("checks JWT app_metadata.role === admin and slugifies names", () => {
    expect(isAdminJwtUser({ app_metadata: { role: "admin" } })).toBe(true);
    expect(isAdminJwtUser({ app_metadata: { role: "customer" } })).toBe(false);
    expect(isAdminJwtUser(null)).toBe(false);
    expect(slugifyProductName("Teddy Plush Coat 2026!")).toBe("teddy-plush-coat-2026");
  });
});
