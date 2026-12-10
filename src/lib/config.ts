export const STORE_CONFIG = {
  brandName: "Pawvia",
  taglineEn: "Happy Pets ♥ Happier You",
  taglineAr: "حيوانات أليفة سعيدة ♥ وأنتم أسعد",
  currency: "KWD",
  freeDeliveryThresholdKwd: 15.0,
  standardDeliveryFeeKwd: 1.5,
  expressDeliveryFeeKwd: 2.5,
  expressCutoffHourKuwait: 16, // 4:00 PM AST
  scheduledTimeSlots: ["10:00-13:00", "13:00-17:00", "17:00-21:00"] as const,
  defaultBundleDiscountPercent: 15,
  vipCouponCode: "PAWVIAVIP",
  vipCouponDiscountPercent: 10,
  referralRewardKwd: 1.0,
  supportedLocales: ["en", "ar"] as const,
  defaultLocale: "en" as const,
} as const;

export type AppLocale = (typeof STORE_CONFIG.supportedLocales)[number];
export type DeliveryOptionType = "standard" | "express" | "scheduled";
