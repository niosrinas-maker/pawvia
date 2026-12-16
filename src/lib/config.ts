import type { ProductCategory } from "@/types/db";

/**
 * Arabic brand transliteration (switch between "بافيا" and "باوفيا" here after native Kuwaiti review).
 */
export const BRAND_NAME_AR = "بافيا" as const;

export const CATEGORY_TO_URL_SLUG = {
  clothing: "clothing",
  collars_leashes: "collars-leashes",
  toys: "toys",
  bowls_feeders: "bowls-feeders",
  beds_grooming: "beds-grooming",
  accessories: "accessories",
} as const satisfies Record<ProductCategory, string>;

export type CategoryUrlSlug = (typeof CATEGORY_TO_URL_SLUG)[ProductCategory];

export const URL_SLUG_TO_CATEGORY: Record<string, ProductCategory> = {
  clothing: "clothing",
  "collars-leashes": "collars_leashes",
  toys: "toys",
  "bowls-feeders": "bowls_feeders",
  "beds-grooming": "beds_grooming",
  accessories: "accessories",
};

export const LEGACY_UNDERSCORE_CATEGORY_SLUGS: Array<{
  legacy: ProductCategory;
  slug: CategoryUrlSlug;
}> = [
  { legacy: "collars_leashes", slug: "collars-leashes" },
  { legacy: "bowls_feeders", slug: "bowls-feeders" },
  { legacy: "beds_grooming", slug: "beds-grooming" },
];

export function categoryToUrlSlug(category: ProductCategory): CategoryUrlSlug {
  return CATEGORY_TO_URL_SLUG[category];
}

export function urlSlugToCategory(slug: string | undefined | null): ProductCategory | null {
  if (!slug) return null;
  if (slug in URL_SLUG_TO_CATEGORY) {
    return URL_SLUG_TO_CATEGORY[slug];
  }
  return null;
}

export interface GovernorateEta {
  id: "asimah" | "hawalli" | "farwaniya" | "mubarak" | "ahmadi" | "jahra";
  nameEn: string;
  nameAr: string;
  standardEtaEn: string;
  standardEtaAr: string;
  expressEtaEn: string;
  expressEtaAr: string;
}

export const INTRO_TOTAL_MS = 1400 as const;

export const STORE_CONFIG = {
  brandName: "Pawvia",
  brandNameAr: BRAND_NAME_AR,
  taglineEn: "Happy Pets ♥ Happier You",
  taglineAr: "حيوانات أليفة سعيدة ♥ وأنتم أسعد",
  currency: "KWD",
  introTotalMs: INTRO_TOTAL_MS,
  introEmblemMs: 600,
  introRevealMs: 800,
  introSkipShowMs: 200,
  introSkipExitMs: 250,
  marqueePrimaryDurationSec: 40,
  marqueeSecondaryDurationSec: 52,
  rewardsEnabled: process.env.NEXT_PUBLIC_REWARDS_ENABLED === "true",
  freeDeliveryThresholdKwd: 15.0,
  standardDeliveryFeeKwd: 1.5,
  expressDeliveryFeeKwd: 2.5,
  expressCutoffHourKuwait: 16, // 4:00 PM AST
  supportHoursEn: "Daily 10:00 AM – 10:00 PM AST (Kuwait Time)",
  supportHoursAr: "يومياً 10:00 صباحاً – 10:00 مساءً بتوقيت الكويت",
  commercialLicenceNumber: process.env.NEXT_PUBLIC_COMMERCIAL_LICENCE?.trim() || "",
  scheduledTimeSlots: ["10:00-13:00", "13:00-17:00", "17:00-21:00"] as const,
  governorateEtas: [
    {
      id: "asimah",
      nameEn: "Al Asimah (Capital)",
      nameAr: "العاصمة",
      standardEtaEn: "Same day or next day",
      standardEtaAr: "نفس اليوم أو اليوم التالي",
      expressEtaEn: "Within 3–4 hrs (before 4 PM AST)",
      expressEtaAr: "خلال 3–4 ساعات (قبل 4 عصراً)",
    },
    {
      id: "hawalli",
      nameEn: "Hawalli",
      nameAr: "حولي",
      standardEtaEn: "Same day or next day",
      standardEtaAr: "نفس اليوم أو اليوم التالي",
      expressEtaEn: "Within 3–4 hrs (before 4 PM AST)",
      expressEtaAr: "خلال 3–4 ساعات (قبل 4 عصراً)",
    },
    {
      id: "farwaniya",
      nameEn: "Farwaniya",
      nameAr: "الفروانية",
      standardEtaEn: "Same day or next day",
      standardEtaAr: "نفس اليوم أو اليوم التالي",
      expressEtaEn: "Within 4 hrs (before 4 PM AST)",
      expressEtaAr: "خلال 4 ساعات (قبل 4 عصراً)",
    },
    {
      id: "mubarak",
      nameEn: "Mubarak Al-Kabeer",
      nameAr: "مبارك الكبير",
      standardEtaEn: "Same day or next day",
      standardEtaAr: "نفس اليوم أو اليوم التالي",
      expressEtaEn: "Within 4 hrs (before 4 PM AST)",
      expressEtaAr: "خلال 4 ساعات (قبل 4 عصراً)",
    },
    {
      id: "ahmadi",
      nameEn: "Ahmadi",
      nameAr: "الأحمدي",
      standardEtaEn: "Next day (morning/evening)",
      standardEtaAr: "اليوم التالي (صباحاً / مساءً)",
      expressEtaEn: "Same evening (before 4 PM AST)",
      expressEtaAr: "نفس المساء (قبل 4 عصراً)",
    },
    {
      id: "jahra",
      nameEn: "Jahra",
      nameAr: "الجهراء",
      standardEtaEn: "Next day (morning/evening)",
      standardEtaAr: "اليوم التالي (صباحاً / مساءً)",
      expressEtaEn: "Same evening (before 4 PM AST)",
      expressEtaAr: "نفس المساء (قبل 4 عصراً)",
    },
  ] as readonly GovernorateEta[],
  defaultBundleDiscountPercent: 15,
  maxTotalDiscountPercentOfSubtotal: 35,
  vipCouponCode: "PAWVIAVIP",
  vipCouponDiscountPercent: 10,
  referralRewardKwd: 1.0,
  orderHoldMinutes: 15,
  codRoundingStepKwd: 0.005,
  codOtpEnabled: process.env.NEXT_PUBLIC_COD_OTP_ENABLED === "true",
  codOtpThresholdKwd: Number(process.env.NEXT_PUBLIC_COD_OTP_THRESHOLD_KWD || "20"),
  showEmptyCollections: false,
  cardDefaultMediaTouch: "on_pet" as "on_pet" | "studio",
  minSpinFrames: 12,
  supportedLocales: ["en", "ar"] as const,
  defaultLocale: "en" as const,
} as const;

export type AppLocale = (typeof STORE_CONFIG.supportedLocales)[number];
export type DeliveryOptionType = "standard" | "express" | "scheduled";
