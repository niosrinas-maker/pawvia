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

export const PRODUCT_CATEGORY_VALUES = [
  "clothing",
  "collars_leashes",
  "toys",
  "bowls_feeders",
  "beds_grooming",
  "accessories",
] as const;

export const PET_TYPE_VALUES = ["dog", "cat", "bird", "small_pet"] as const;

export const IMPORT_MAX_FILE_BYTES = 1_048_576; // 1 MB
export const IMPORT_MAX_CSV_ROWS = 500;

export const productImagesSchema = z.object({
  main: imageEntrySchema.optional(),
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

export const productMediaItemSchema = z.object({
  id: z.string().trim().min(1).optional(),
  kind: z.enum(["front", "side", "back", "lifestyle", "macro", "detail", "spin_frame"]),
  url: z.string().trim().min(1, "Media URL is required"),
  alt_en: z.string().trim().default(""),
  alt_ar: z.string().trim().default(""),
  color_hex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  variant_id: z.string().uuid().nullable().optional(),
  sort_order: z.number().int().min(0).default(0),
});

export type ProductMediaItemInput = z.infer<typeof productMediaItemSchema>;

export const variantFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    size: z.string().trim().min(1, "Option is required").max(40, "Option too long"),
    dimension_label: z.string().trim().max(40).nullable().optional(),
    length_cm: z.number().positive().max(400).nullable().optional(),
    width_cm: z.number().positive().max(400).nullable().optional(),
    height_cm: z.number().positive().max(400).nullable().optional(),
    color_name: z.string().trim().min(1, "Color name is required"),
    color_hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Valid hex color required"),
    stock_qty: z.number().int().min(0, "Stock must be >= 0"),
    price_kwd: z.number().min(0).nullable().optional(),
    sale_price_kwd: z.number().min(0).nullable().optional(),
    image_media_id: z.string().trim().min(1).nullable().optional(),
    sku: z.string().trim().min(2, "Variant SKU is required"),
    low_stock_threshold: z.number().int().min(0).default(3),
  })
  .refine(
    (v) =>
      v.sale_price_kwd == null ||
      v.price_kwd == null ||
      v.sale_price_kwd < v.price_kwd,
    {
      path: ["sale_price_kwd"],
      message: "Variant sale price must be strictly lower than variant price",
    },
  );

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
    category: z.enum(PRODUCT_CATEGORY_VALUES),
    pet_types: z.array(z.enum(PET_TYPE_VALUES)).min(1, "Select at least one pet type"),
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
    highlights_en: z.array(z.string().trim().min(1)).default([]),
    highlights_ar: z.array(z.string().trim().min(1)).default([]),
    materials_en: z.string().trim().nullable().optional(),
    materials_ar: z.string().trim().nullable().optional(),
    care_en: z.string().trim().nullable().optional(),
    care_ar: z.string().trim().nullable().optional(),
    reward_points: z.number().int().min(0).nullable().optional(),
    express_eligible: z.boolean().default(false),
    is_subscribable: z.boolean().default(false),
    subscription_discount_percent: z.number().min(0).max(30).nullable().optional(),
    bundle_with: z.array(z.string().uuid()).default([]),
    bundle_discount_percent: z.number().int().min(0).max(90).default(15),
    bundle_spotlight: z.boolean().default(false),
    is_new: z.boolean().default(false),
    is_best_seller: z.boolean().default(false),
    is_featured: z.boolean().default(false),
    is_active: z.boolean().default(true),
    variants: z.array(variantFormSchema).min(1, "Add at least one variant"),
    product_media: z.array(productMediaItemSchema).default([]),
  })
  .refine(
    (data) =>
      data.sale_price_kwd === null ||
      (typeof data.sale_price_kwd === "number" && data.sale_price_kwd < data.price_kwd),
    {
      path: ["sale_price_kwd"],
      message: "Sale price must be strictly lower than original price",
    },
  )
  .refine(
    (data) => !data.is_active || Boolean(data.images?.main),
    {
      path: ["images", "main"],
      message: "Active products require a Main Studio Image (upload a photo or save as Draft)",
    },
  );

export const BULK_IMPORT_MODES = [
  "create_drafts",
  "update_prices_stock",
  "update_drafts_full",
] as const;

export const bulkImportRequestSchema = z.object({
  csvText: z.string().min(1, "CSV content is required"),
  mode: z.enum(BULK_IMPORT_MODES).default("create_drafts"),
  stockMode: z.enum(["add", "set"]).default("add"),
  updateExistingDrafts: z.boolean().default(false),
  overwriteConflicts: z.boolean().default(false),
  dryRun: z.boolean().default(false),
  reviewedRisky: z.boolean().default(false),
  fileName: z.string().trim().max(240).optional(),
});

export type BulkImportRequestInput = z.infer<typeof bulkImportRequestSchema>;

export const bulkPhotoCommitItemSchema = z.object({
  slot: z.string().trim().min(1).max(40),
  slotKind: z.enum(["main", "front", "side", "back", "lifestyle", "macro", "detail"]),
  slotIndex: z.number().int().min(1).nullable(),
  url: z
    .string()
    .trim()
    .url("Photo URL must be a valid URL")
    .refine(
      (u) => u.startsWith("https://") || u.startsWith("http://"),
      "Photo URL must be http(s)",
    ),
  alt_en: z.string().trim().max(200),
  alt_ar: z.string().trim().max(200),
  color_hex: z
    .string()
    .trim()
    .regex(/^#[0-9A-F]{6}$/)
    .nullable(),
  variant_id: z.string().uuid().nullable(),
});

export const bulkPhotosCommitSchema = z.object({
  productId: z.string().uuid(),
  replaceExisting: z.boolean().default(false),
  photos: z.array(bulkPhotoCommitItemSchema).min(1).max(50),
});

export const bulkPublishSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1, "Select at least one product").max(500),
});

export type ProductFormInput = z.infer<typeof productFormSchema>;

export const storeSettingsBundleSchema = z.object({
  delivery: z.object({
    standard_fee_kwd: z.number().min(0).max(50),
    free_threshold_kwd: z.number().min(0).max(500),
  }),
  express: z.object({
    enabled: z.boolean(),
    fee_kwd: z.number().min(0).max(50),
    cutoff_time: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM 24-hour format"),
    service_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, "Use HH:MM-HH:MM format"),
    area_slugs: z.array(z.string().trim().min(1)).default([]),
    promise_minutes: z.number().int().min(10).max(1440).nullable(),
  }),
  rewards: z.object({
    enabled: z.boolean(),
    points_per_kwd: z.number().int().min(0).max(1000),
    kwd_per_100_points: z.number().min(0).max(100),
  }),
  subscription: z.object({
    enabled: z.boolean(),
    intervals: z
      .array(z.union([z.literal(2), z.literal(4), z.literal(6)]))
      .min(1, "Select at least one interval"),
    default_discount_percent: z.number().min(0).max(30),
  }),
  sizing: z.object({
    bed_clearance_cm: z.number().int().min(0).max(60),
  }),
});

export type StoreSettingsBundleInput = z.infer<typeof storeSettingsBundleSchema>;

export const collectionFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2, "Slug is required")
    .regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers, and hyphens only"),
  title_en: z.string().trim().min(2, "English title is required"),
  title_ar: z.string().trim().min(2, "Arabic title is required"),
  hook_en: z.string().trim().default(""),
  hook_ar: z.string().trim().default(""),
  image_url: z.string().trim().nullable().optional().default(null),
  filter: z
    .object({
      category: z
        .enum([
          "clothing",
          "collars_leashes",
          "toys",
          "bowls_feeders",
          "beds_grooming",
          "accessories",
        ])
        .optional(),
      pet_type: z.enum(["dog", "cat", "bird", "small_pet"]).optional(),
      tag: z.string().trim().optional(),
    })
    .default({}),
  href: z.string().trim().nullable().optional().default(null),
  bento_size: z.enum(["hero", "wide", "tall", "small"]).default("small"),
  sort_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

export const petTipFormSchema = z.object({
  id: z.string().uuid().optional(),
  title_en: z.string().trim().min(2, "English title is required"),
  title_ar: z.string().trim().min(2, "Arabic title is required"),
  body_en: z.string().trim().min(5, "English body is required"),
  body_ar: z.string().trim().min(5, "Arabic body is required"),
  image_url: z.string().trim().nullable(),
  cta_label_en: z.string().trim().min(1, "English CTA label is required"),
  cta_label_ar: z.string().trim().min(1, "Arabic CTA label is required"),
  cta_href: z.string().trim().min(1, "CTA link is required"),
  sort_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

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
