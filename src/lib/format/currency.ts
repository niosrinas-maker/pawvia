import type { AppLocale } from "@/lib/config";

/**
 * Formats an amount in Kuwaiti Dinar with exactly 3 decimal places and Latin digits.
 * EN: "4.500 KWD"
 * AR: "4.500 د.ك"
 */
export function formatKWD(amount: number | string, locale: AppLocale | string = "en"): string {
  const numeric = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  const isArabic = locale === "ar";
  const intlLocale = isArabic ? "ar-KW-u-nu-latn" : "en-KW";

  const formattedNumber = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
    useGrouping: true,
  }).format(safeValue);

  return isArabic ? `${formattedNumber} د.ك` : `${formattedNumber} KWD`;
}

export function normalizeKuwaitPhoneInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, 8);
}

export function formatKuwaitPhoneDisplay(digits: string): string {
  const clean = normalizeKuwaitPhoneInput(digits);
  if (clean.length <= 4) return clean ? `+965 ${clean}` : "+965 ";
  return `+965 ${clean.slice(0, 4)} ${clean.slice(4)}`;
}
