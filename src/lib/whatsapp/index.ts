import { BRAND_NAME_AR, type AppLocale } from "@/lib/config";
import { validatePublicEnv } from "@/lib/env";
import { formatKWD } from "@/lib/format/currency";
import type { OrderPricingSummary } from "@/lib/pricing";

export function getWhatsAppNumber(): string {
  const env = validatePublicEnv();
  if (env.ok && env.data) {
    return env.data.NEXT_PUBLIC_WHATSAPP_NUMBER;
  }
  const raw = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "";
  return raw.replace(/\D/g, "");
}

export function buildWhatsAppUrl(locale: AppLocale | string, customMessage?: string): string {
  const number = getWhatsAppNumber();
  const defaultGreeting =
    locale === "ar"
      ? `مرحباً ${BRAND_NAME_AR}! أحتاج مساعدة بخصوص إكسسوارات وملابس الحيوانات الأليفة.`
      : "Hi Pawvia! I'd love some help with pet accessories and sizing.";

  const text = encodeURIComponent(customMessage ?? defaultGreeting);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

export interface ProductWhatsAppOrderParams {
  productName: string;
  size: string | null;
  colorName: string | null;
  quantity: number;
  unitPriceKwd: number;
  productUrl: string;
}

export function buildProductWhatsAppUrl(
  locale: AppLocale | string,
  params: ProductWhatsAppOrderParams,
): string {
  const formattedPrice = formatKWD(params.unitPriceKwd * params.quantity, locale);
  const isArabic = locale === "ar";

  const message = isArabic
    ? [
        `مرحباً ${BRAND_NAME_AR}! أود طلب المنتج التالي:`,
        `• المنتج: ${params.productName}`,
        params.size ? `• المقاس: ${params.size}` : null,
        params.colorName ? `• اللون: ${params.colorName}` : null,
        `• الكمية: ${params.quantity}`,
        `• الإجمالي: ${formattedPrice}`,
        `• الرابط: ${params.productUrl}`,
        `منطقتي في الكويت: (يرجى كتابة المنطقة / القطعة)`,
      ]
        .filter(Boolean)
        .join("\n")
    : [
        `Hi Pawvia! I'd like to order:`,
        `• Product: ${params.productName}`,
        params.size ? `• Size: ${params.size}` : null,
        params.colorName ? `• Color: ${params.colorName}` : null,
        `• Quantity: ${params.quantity}`,
        `• Price: ${formattedPrice}`,
        `• Link: ${params.productUrl}`,
        `My Kuwait delivery area: (please enter area / block)`,
      ]
        .filter(Boolean)
        .join("\n");

  return buildWhatsAppUrl(locale, message);
}

export interface CartWhatsAppItem {
  nameEn: string;
  nameAr: string;
  size: string | null;
  colorName: string | null;
  quantity: number;
  unitPriceKwd: number;
}

export function buildCartWhatsAppUrl(
  locale: AppLocale | string,
  params: {
    items: CartWhatsAppItem[];
    pricing: OrderPricingSummary;
    couponCode?: string | null;
    orderNumber?: string | null;
    areaLabel?: string | null;
  },
): string {
  const isArabic = locale === "ar";
  const lines = params.items.map((item) => {
    const label = isArabic ? item.nameAr : item.nameEn;
    const attrs = [item.size, item.colorName].filter(Boolean).join(" / ");
    const lineTotal = formatKWD(item.unitPriceKwd * item.quantity, locale);
    return `• ${label}${attrs ? ` (${attrs})` : ""} × ${item.quantity} — ${lineTotal}`;
  });

  const summary = isArabic
    ? [
        params.orderNumber
          ? `مرحباً ${BRAND_NAME_AR}! تأكيد طلبي رقم ${params.orderNumber}:`
          : `مرحباً ${BRAND_NAME_AR}! أود طلب محتويات سلة التسوق:`,
        ...lines,
        params.pricing.totalDiscountKwd > 0
          ? `• إجمالي الخصم${params.couponCode ? ` (${params.couponCode})` : ""}: -${formatKWD(params.pricing.totalDiscountKwd, locale)}`
          : null,
        `• التوصيل: ${formatKWD(params.pricing.deliveryFeeKwd, locale)}`,
        `• الإجمالي النهائي: ${formatKWD(params.pricing.totalKwd, locale)}`,
        params.areaLabel
          ? `• منطقة التوصيل في الكويت: ${params.areaLabel}`
          : `منطقتي في الكويت: (يرجى كتابة المنطقة / القطعة)`,
      ]
        .filter(Boolean)
        .join("\n")
    : [
        params.orderNumber
          ? `Hi Pawvia! Here is my order ${params.orderNumber}:`
          : `Hi Pawvia! I'd like to order my cart:`,
        ...lines,
        params.pricing.totalDiscountKwd > 0
          ? `• Discounts${params.couponCode ? ` (${params.couponCode})` : ""}: -${formatKWD(params.pricing.totalDiscountKwd, locale)}`
          : null,
        `• Delivery: ${formatKWD(params.pricing.deliveryFeeKwd, locale)}`,
        `• Total: ${formatKWD(params.pricing.totalKwd, locale)}`,
        params.areaLabel
          ? `• Kuwait delivery area: ${params.areaLabel}`
          : `My Kuwait delivery area: (please enter area / block)`,
      ]
        .filter(Boolean)
        .join("\n");

  return buildWhatsAppUrl(locale, summary);
}
