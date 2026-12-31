import { STORE_CONFIG, type GovernorateEta } from "@/lib/config";

export const DEFAULT_EXPRESS_CUTOFF_TIME = `${String(STORE_CONFIG.expressCutoffHourKuwait).padStart(2, "0")}:00`;

interface ParsedCutoff {
  hour24: number;
  minute: number;
  hhmm: string;
}

export function parseExpressCutoffTime(cutoffTime?: string | null): ParsedCutoff {
  const match = (cutoffTime ?? "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    const hour24 = Number(match[1]);
    const minute = Number(match[2]);
    if (
      Number.isInteger(hour24) &&
      hour24 >= 0 &&
      hour24 <= 23 &&
      Number.isInteger(minute) &&
      minute >= 0 &&
      minute <= 59
    ) {
      return {
        hour24,
        minute,
        hhmm: `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      };
    }
  }
  const fallbackHour = STORE_CONFIG.expressCutoffHourKuwait;
  return {
    hour24: fallbackHour,
    minute: 0,
    hhmm: `${String(fallbackHour).padStart(2, "0")}:00`,
  };
}

export function formatExpressCutoffTime(
  cutoffTime: string | null | undefined,
  locale: string,
  options?: { short?: boolean },
): string {
  const { hour24, minute } = parseExpressCutoffTime(cutoffTime);
  const isArabic = locale === "ar";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minPart = options?.short && minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`;

  if (options?.short) {
    if (isArabic) {
      const arPeriod =
        hour24 < 12 ? "صباحاً" : hour24 <= 16 ? "عصراً" : "مساءً";
      return `${h12}${minPart} ${arPeriod}`;
    }
    const enPeriod = hour24 >= 12 ? "PM" : "AM";
    return `${h12}${minPart} ${enPeriod} AST`;
  }

  const suffix = hour24 >= 12 ? (isArabic ? "مساءً" : "PM") : isArabic ? "صباحاً" : "AM";
  return `${h12}:${String(minute).padStart(2, "0")} ${suffix} ${isArabic ? "بتوقيت الكويت" : "AST"}`;
}

export function formatGovernorateExpressEta(
  gov: GovernorateEta,
  cutoffTime: string | null | undefined,
  locale: string,
): string {
  const isArabic = locale === "ar";
  const shortCutoff = formatExpressCutoffTime(cutoffTime, locale, { short: true });
  const raw = isArabic ? gov.expressEtaAr : gov.expressEtaEn;
  if (isArabic) {
    return raw.replace(/قبل\s+[^)]+/, `قبل ${shortCutoff}`);
  }
  return raw.replace(/before\s+[^)]+/i, `before ${shortCutoff}`);
}
