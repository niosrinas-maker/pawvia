/**
 * Arabic brand transliteration (switch between "بافيا" and "باوفيا" here after native Kuwaiti review).
 */
export const BRAND_NAME_AR = "بافيا" as const;

export interface GovernorateEta {
  id: "asimah" | "hawalli" | "farwaniya" | "mubarak" | "ahmadi" | "jahra";
  nameEn: string;
  nameAr: string;
  standardEtaEn: string;
  standardEtaAr: string;
  expressEtaEn: string;
  expressEtaAr: string;
}

export const STORE_CONFIG = {
  brandName: "Pawvia",
  brandNameAr: BRAND_NAME_AR,
  taglineEn: "Happy Pets ♥ Happier You",
  taglineAr: "حيوانات أليفة سعيدة ♥ وأنتم أسعد",
  currency: "KWD",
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
  vipCouponCode: "PAWVIAVIP",
  vipCouponDiscountPercent: 10,
  referralRewardKwd: 1.0,
  supportedLocales: ["en", "ar"] as const,
  defaultLocale: "en" as const,
} as const;

export type AppLocale = (typeof STORE_CONFIG.supportedLocales)[number];
export type DeliveryOptionType = "standard" | "express" | "scheduled";
