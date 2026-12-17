// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  collectionFormSchema,
  DEFAULT_ANIMATION_CONFIG,
  petTipFormSchema,
  productFormSchema,
  storeSettingsBundleSchema,
} from "@/lib/admin/schemas";

const mockGetUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock("next-intl/middleware", () => ({
  default: () => () => new Response("intl-ok", { status: 200 }),
}));

describe("Prompt D — Admin Studio Schemas, Settings Validation & 0014 Security", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origUrl = mutableEnv.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const origWa = mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER;

  afterEach(() => {
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = origWa;
    vi.clearAllMocks();
  });

  it("validates extended product studio schema including variant prices, dimensions, highlights & media", () => {
    const valid = productFormSchema.safeParse({
      id: "11111111-1111-4111-8111-111111111199",
      slug: "orthopedic-lounger-bed",
      name_en: "Orthopedic Lounger Bed",
      name_ar: "سرير طبي مريح",
      description_en: "Memory-foam bolster bed for Kuwait homes.",
      description_ar: "سرير مريح بدعم إضافي.",
      category: "beds_grooming",
      pet_types: ["dog", "cat"],
      price_kwd: 12.5,
      sale_price_kwd: 9.75,
      sku: "PWV-BED-001",
      images: { main: "/demo/crops/nordic-front.webp" },
      model_3d_url: null,
      animation_config: DEFAULT_ANIMATION_CONFIG,
      tags: ["orthopedic", "demo"],
      key_spec_en: "Washable zip cover",
      key_spec_ar: "غطاء قابل للغسل",
      highlights_en: ["Supportive high-density bolster", "Non-slip base"],
      highlights_ar: ["حواف داعمة للرأس والرقبة", "قاعدة مانعة للانزلاق"],
      materials_en: "Cotton twill & orthopedic foam",
      materials_ar: "قطن متين وإسفنج داعم",
      care_en: "Remove outer cover and wash cold.",
      care_ar: "يُفك الغطاء ويُغسل بماء بارد.",
      reward_points: 15,
      express_eligible: true,
      is_subscribable: true,
      subscription_discount_percent: 12.5,
      bundle_with: [],
      bundle_discount_percent: 15,
      bundle_spotlight: true,
      is_new: true,
      is_best_seller: false,
      is_featured: true,
      is_active: true,
      variants: [
        {
          size: "75x55cm",
          dimension_label: "Medium 75×55",
          length_cm: 75,
          width_cm: 55,
          height_cm: 18,
          color_name: "Cream",
          color_hex: "#FAF6F0",
          stock_qty: 8,
          price_kwd: 14.0,
          sale_price_kwd: 11.5,
          image_media_id: "media-draft-1",
          sku: "PWV-BED-001-M",
          low_stock_threshold: 2,
        },
      ],
      product_media: [
        {
          id: "media-draft-1",
          kind: "macro",
          url: "/demo/crops/nordic-cat-closeup.webp",
          alt_en: "Quilted bolster texture",
          alt_ar: "تفاصيل نسيج السرير",
          color_hex: "#FAF6F0",
          variant_id: null,
          sort_order: 0,
        },
      ],
    });
    expect(valid.success).toBe(true);

    // Rejects subscription discount > 30%
    const badDiscount = productFormSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      subscription_discount_percent: 45,
    });
    expect(badDiscount.success).toBe(false);

    // Rejects variant sale_price >= variant price
    const badVariantSale = productFormSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      variants: [
        {
          size: "M",
          color_name: "Cream",
          color_hex: "#FAF6F0",
          stock_qty: 3,
          price_kwd: 10.0,
          sale_price_kwd: 10.5,
          sku: "PWV-BED-BAD",
          low_stock_threshold: 2,
        },
      ],
    });
    expect(badVariantSale.success).toBe(false);

    // Rejects key_spec longer than 24 chars
    const longSpec = productFormSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      key_spec_en: "Way more than twenty four characters total",
    });
    expect(longSpec.success).toBe(false);
  });

  it("validates store_settings, collection, and pet_tip admin schemas", () => {
    const validSettings = storeSettingsBundleSchema.safeParse({
      delivery: { standard_fee_kwd: 1.5, free_threshold_kwd: 15 },
      express: {
        enabled: true,
        fee_kwd: 2,
        cutoff_time: "17:00",
        service_hours: "09:00-21:00",
        area_slugs: ["Salmiya", "Hawalli"],
        promise_minutes: 90,
      },
      rewards: { enabled: true, points_per_kwd: 2, kwd_per_100_points: 1 },
      subscription: { enabled: true, intervals: [2, 4, 6], default_discount_percent: 10 },
      sizing: { bed_clearance_cm: 15 },
    });
    expect(validSettings.success).toBe(true);

    const badSettings = storeSettingsBundleSchema.safeParse({
      delivery: { standard_fee_kwd: 1.5, free_threshold_kwd: 15 },
      express: {
        enabled: true,
        fee_kwd: 2,
        cutoff_time: "5pm",
        service_hours: "09:00-21:00",
        area_slugs: [],
        promise_minutes: 90,
      },
      rewards: { enabled: false, points_per_kwd: 1, kwd_per_100_points: 1 },
      subscription: { enabled: false, intervals: [], default_discount_percent: 40 },
      sizing: { bed_clearance_cm: 15 },
    });
    expect(badSettings.success).toBe(false);

    expect(
      collectionFormSchema.safeParse({
        slug: "summer-cooling",
        title_en: "Summer Cooling",
        title_ar: "مستلزمات الصيف",
        bento_size: "wide",
        sort_order: 20,
      }).success,
    ).toBe(true);

    expect(
      petTipFormSchema.safeParse({
        title_en: "Cooling Mat Tip",
        title_ar: "نصيحة الصيف",
        body_en: "Place mats away from sunny windows.",
        body_ar: "ضع السجادة المبردة في مكان مظلل.",
        image_url: null,
        cta_label_en: "Explore",
        cta_label_ar: "تصفح",
        cta_href: "/collections/dogs",
      }).success,
    ).toBe(true);
  });

  it("enforces RLS, storage prefix scoping & is_admin() inside 0014_v2_admin.sql", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0014_v2_admin.sql"),
      "utf8",
    );

    expect(sql).toContain("products/%/media/%");
    expect(sql).toContain("products/%/spin/%");
    expect(sql).toContain("collections/%");
    expect(sql).toContain("tips/%");

    for (const table of [
      "collections",
      "pet_tips",
      "product_media",
      "store_settings",
      "breeds",
      "subscriptions",
    ]) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
    }

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.admin_subscription_summary()");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("IF NOT public.is_admin() THEN");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.admin_subscription_summary() FROM PUBLIC");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.admin_subscription_summary() FROM anon");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS model_3d_url text NULL");
  });

  it("blocks unauthenticated and non-admin requests across new Prompt D admin pages in proxy.ts", async () => {
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key-minimum-twenty-chars-long";
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = "96555123456";

    const { proxy } = await import("@/proxy");

    const paths = [
      "/admin/settings",
      "/admin/collections",
      "/admin/tips",
      "/admin/subscriptions",
    ];

    // 1. Unauthenticated -> redirect /admin/login
    mockGetUser.mockResolvedValue({ data: { user: null } });
    for (const p of paths) {
      const res = await proxy(new NextRequest(`http://localhost:3000${p}`));
      expect(res.status, p).toBe(307);
      expect(res.headers.get("location")).toContain("/admin/login");
    }

    // 2. Authenticated non-admin -> redirect /admin/access-denied
    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-customer", app_metadata: { role: "customer" } } },
    });
    for (const p of paths) {
      const res = await proxy(new NextRequest(`http://localhost:3000${p}`));
      expect(res.status, p).toBe(307);
      expect(res.headers.get("location")).toContain("/admin/access-denied");
    }

    // 3. Authenticated admin -> allowed cleanly
    mockGetUser.mockResolvedValue({
      data: { user: { id: "u-admin", app_metadata: { role: "admin" } } },
    });
    for (const p of paths) {
      const res = await proxy(new NextRequest(`http://localhost:3000${p}`));
      expect(res.status, p).toBe(200);
    }
  });
});
