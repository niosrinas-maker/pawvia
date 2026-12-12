import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { BRAND_NAME_AR } from "@/lib/config";
import { routing } from "./routing";

function applyArabicBrandName(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replaceAll("بافيا", BRAND_NAME_AR);
  }
  if (Array.isArray(value)) {
    return value.map(applyArabicBrandName);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = applyArabicBrandName(v);
    }
    return out;
  }
  return value;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const rawMessages = (await import(`../messages/${locale}.json`)).default as Record<string, unknown>;
  const messages =
    locale === "ar" ? (applyArabicBrandName(rawMessages) as Record<string, unknown>) : rawMessages;

  return {
    locale,
    messages,
  };
});
