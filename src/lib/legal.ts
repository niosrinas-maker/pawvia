import { readFile } from "node:fs/promises";
import path from "node:path";
import { BRAND_NAME_AR } from "@/lib/config";

export type LegalDocKey = "terms" | "privacy" | "returns" | "shipping";

const LEGAL_META: Record<
  LegalDocKey,
  {
    titleEn: string;
    titleAr: string;
    descEn: string;
    descAr: string;
  }
> = {
  terms: {
    titleEn: "Terms & Conditions",
    titleAr: "الشروط والأحكام",
    descEn: "Pawvia Kuwait terms of service, pricing, and ordering guidelines.",
    descAr: `شروط الخدمة والطلبات والأسعار في متجر ${BRAND_NAME_AR} الكويت.`,
  },
  privacy: {
    titleEn: "Privacy Policy",
    titleAr: "سياسة الخصوصية",
    descEn: "How Pawvia protects your customer, delivery, and pet profile data.",
    descAr: `كيف يحمي متجر ${BRAND_NAME_AR} بيانات العملاء والتوصيل وملفات الحيوانات الأليفة.`,
  },
  returns: {
    titleEn: "Returns & Size Exchange Policy",
    titleAr: "سياسة الاسترجاع واستبدال المقاسات",
    descEn: "7-day Kuwait size exchange policy for Pawvia pet clothing and accessories.",
    descAr: "سياسة استبدال المقاسات والاسترجاع خلال 7 أيام في الكويت.",
  },
  shipping: {
    titleEn: "Kuwait Shipping & Delivery",
    titleAr: "الشحن والتوصيل في الكويت",
    descEn: "Standard, same-day express, and scheduled courier delivery across Kuwait.",
    descAr: "خيارات ورسوم التوصيل القياسي والسريع والمجدول في جميع محافظات الكويت.",
  },
};

export function getLegalMeta(docKey: LegalDocKey, locale: string) {
  const meta = LEGAL_META[docKey];
  const isArabic = locale === "ar";
  return {
    title: isArabic ? meta.titleAr : meta.titleEn,
    description: isArabic ? meta.descAr : meta.descEn,
  };
}

export async function getLegalMarkdown(docKey: LegalDocKey, locale: string): Promise<string> {
  const lang = locale === "ar" ? "ar" : "en";
  const filePath = path.join(process.cwd(), "src", "content", "legal", `${docKey}.${lang}.md`);
  const raw = await readFile(filePath, "utf8");
  return lang === "ar" ? raw.replaceAll("{{BRAND_NAME_AR}}", BRAND_NAME_AR) : raw;
}
