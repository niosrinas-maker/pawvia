import { afterEach, describe, expect, it, vi } from "vitest";
import { formatKWD, formatKuwaitPhoneDisplay, normalizeKuwaitPhoneInput } from "@/lib/format/currency";
import { validatePublicEnv } from "@/lib/env";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

describe("formatKWD", () => {
  it("formats English KWD with 3 decimals", () => {
    expect(formatKWD(4.5, "en")).toBe("4.500 KWD");
    expect(formatKWD(15, "en")).toBe("15.000 KWD");
  });

  it("formats Arabic KWD with 3 decimals and Latin digits", () => {
    expect(formatKWD(4.5, "ar")).toBe("4.500 د.ك");
    expect(formatKWD("7.25", "ar")).toBe("7.250 د.ك");
  });

  it("handles Kuwait phone normalization", () => {
    expect(normalizeKuwaitPhoneInput("+965 5512-3456")).toBe("96555123");
    expect(normalizeKuwaitPhoneInput("55123456")).toBe("55123456");
    expect(formatKuwaitPhoneDisplay("55123456")).toBe("+965 5512 3456");
  });
});

describe("validatePublicEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports missing env vars cleanly without throwing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "");

    const res = validatePublicEnv();
    expect(res.ok).toBe(false);
    expect(res.issues.length).toBeGreaterThanOrEqual(3);
  });

  it("accepts valid public env vars", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "a".repeat(32));
    vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "96512345678");

    const res = validatePublicEnv();
    expect(res.ok).toBe(true);
    expect(res.data?.NEXT_PUBLIC_WHATSAPP_NUMBER).toBe("96512345678");
  });
});

describe("buildWhatsAppUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds a localized wa.me link using NEXT_PUBLIC_WHATSAPP_NUMBER", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "a".repeat(32));
    vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "96599887766");

    const enUrl = buildWhatsAppUrl("en");
    const arUrl = buildWhatsAppUrl("ar");

    expect(enUrl).toContain("https://wa.me/96599887766?text=");
    expect(arUrl).toContain("https://wa.me/96599887766?text=");
    expect(arUrl).not.toBe(enUrl);
  });
});
