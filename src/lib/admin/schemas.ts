import { z } from "zod";
import type { ProductAnimationConfig, ProductSize } from "@/types/db";

export const DEFAULT_ANIMATION_CONFIG: ProductAnimationConfig = {
  version: 1,
  preset: "levitation",
  speed: "medium",
  autoPlay: true,
  stage: "warm_cream",
  intensity: 60,
};

export const animationConfigSchema = z.object({
  version: z.literal(1),
  preset: z.enum([
    "levitation",
    "turntable",
    "tilt_parallax",
    "flip_reveal",
    "sparkle_aura",
    "glb_viewer",
  ]),
  speed: z.enum(["slow", "medium", "fast"]),
  autoPlay: z.boolean(),
  stage: z.enum(["warm_cream", "soft_pink", "minimal_white"]),
  intensity: z.number().int().min(0).max(100),
});

/**
 * Validates product.animation_config JSON with Zod and falls back safely to defaults
 * if missing or malformed.
 */
export function parseAnimationConfig(raw: unknown): ProductAnimationConfig {
  const parsed = animationConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_ANIMATION_CONFIG;
}

export const imageCropSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.05).max(1),
  h: z.number().min(0.05).max(1),
});

export const imageEntrySchema = z.union([
  z.string().trim().min(1),
  z.object({
    url: z.string().trim().min(1),
    crop: imageCropSchema.optional(),
  }),
]);

export const productImagesSchema = z.object({
  main: imageEntrySchema,
  front: imageEntrySchema.optional(),
  side: imageEntrySchema.optional(),
  back: imageEntrySchema.optional(),
  lifestyle: z.array(imageEntrySchema).optional(),
});

const sizeChartEntrySchema = z
  .object({
    neck_cm: z.number().min(0).max(200).nullable().optional(),
    chest_cm: z.number().min(0).max(250).nullable().optional(),
    back_length_cm: z.number().min(0).max(250).nullable().optional(),
  })
  .optional();

export const productSizeChartSchema = z
  .object({
    XS: sizeChartEntrySchema,
    S: sizeChartEntrySchema,
    M: sizeChartEntrySchema,
    L: sizeChartEntrySchema,
    XL: sizeChartEntrySchema,
  })
  .partial();

export type AdminSizeChartInput = Partial<Record<ProductSize, { neck_cm?: number | null; chest_cm?: number | null; back_length_cm?: number | null }>>;

export const variantFormSchema = z.object({
  id: z.string().uuid().optional(),
  size: z.string().trim().min(1, "Option is required").max(40, "Option too long"),
  color_name: z.string().trim().min(1, "Color name is required"),
  color_hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Valid hex color required"),
  stock_qty: z.number().int().min(0, "Stock must be >= 0"),
  sku: z.string().trim().min(2, "Variant SKU is required"),
  low_stock_threshold: z.number().int().min(0).default(3),
});

export const productFormSchema = z
  .object({
    id: z.string().uuid(),
    slug: z
      .string()
      .trim()
      .min(2, "Slug is required")
      .regex(/^[a-z0-9-]+$/, "Slug may only contain lowercase letters, numbers, and hyphens"),
    name_en: z.string().trim().min(2, "English name is required"),
    name_ar: z.string().trim().min(2, "Arabic name is required"),
    description_en: z.string().trim().default(""),
    description_ar: z.string().trim().default(""),
    category: z.enum([
      "clothing",
      "collars_leashes",
      "toys",
      "bowls_feeders",
      "beds_grooming",
      "accessories",
    ]),
    pet_types: z
      .array(z.enum(["dog", "cat", "bird", "small_pet"]))
      .min(1, "Select at least one pet type"),
    price_kwd: z.number().min(0, "Price must be >= 0"),
    sale_price_kwd: z.number().min(0).nullable(),
    sku: z.string().trim().min(2, "Product SKU is required"),
    images: productImagesSchema,
    model_3d_url: z.string().trim().nullable(),
    animation_config: animationConfigSchema,
    size_chart: productSizeChartSchema.nullable().optional(),
    tags: z.array(z.string().trim()).default([]),
    key_spec_en: z.string().trim().max(24).nullable().optional(),
    key_spec_ar: z.string().trim().max(24).nullable().optional(),
    bundle_with: z.array(z.string().uuid()).default([]),
    bundle_discount_percent: z.number().int().min(0).max(90).default(15),
    bundle_spotlight: z.boolean().default(false),
    is_new: z.boolean().default(false),
    is_best_seller: z.boolean().default(false),
    is_featured: z.boolean().default(false),
    is_active: z.boolean().default(true),
    variants: z.array(variantFormSchema).min(1, "Add at least one variant"),
  })
  .refine(
    (data) =>
      data.sale_price_kwd === null ||
      (typeof data.sale_price_kwd === "number" && data.sale_price_kwd < data.price_kwd),
    {
      path: ["sale_price_kwd"],
      message: "Sale price must be strictly lower than original price",
    },
  );

export type ProductFormInput = z.infer<typeof productFormSchema>;

export const couponFormSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(3, "Coupon code must be at least 3 characters")
    .regex(/^[A-Z0-9_-]+$/, "Use letters, numbers, - or _ only"),
  type: z.enum(["percent", "fixed"]),
  value: z.number().positive("Value must be greater than 0"),
  min_order_kwd: z.number().min(0).default(0),
  max_discount_kwd: z.number().min(0).nullable().optional(),
  stackable: z.boolean().default(false),
  max_uses: z.number().int().positive().nullable(),
  per_customer_limit: z.number().int().positive().nullable(),
  starts_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  is_active: z.boolean().default(true),
});

export type CouponFormInput = z.infer<typeof couponFormSchema>;

export const bannerFormSchema = z.object({
  id: z.string().uuid().optional(),
  title_en: z.string().trim().min(2, "English title is required"),
  title_ar: z.string().trim().min(2, "Arabic title is required"),
  subtitle_en: z.string().trim().default(""),
  subtitle_ar: z.string().trim().default(""),
  image_url: z.string().trim().nullable(),
  cta_href: z.string().trim().min(1, "CTA link is required"),
  placement: z.enum(["announcement", "hero_strip", "campaign"]),
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  sort_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

export type BannerFormInput = z.infer<typeof bannerFormSchema>;

export function slugifyProductName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}
