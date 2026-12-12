import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { STORE_CONFIG } from "@/lib/config";
import { roundKwd } from "@/lib/pricing";
import { checkMemoryRateLimit, getClientIp, normalizeKuwaitPhone } from "@/lib/rate-limit";
import { createSessionServerClient } from "@/lib/supabase/server";

const validateSchema = z.object({
  code: z.string().trim().min(1),
  subtotal: z.number().min(0),
  phone: z.string().optional(),
  hasBundle: z.boolean().optional().default(false),
  bundleDiscountKwd: z.number().min(0).optional().default(0),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const ipRate = checkMemoryRateLimit(`coupon:ip:${ip}`, 30, 60_000);
  if (!ipRate.allowed) {
    return NextResponse.json(
      { valid: false, reason: "rate_limited", discount_kwd: 0 },
      { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSec) } },
    );
  }

  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json(
      { valid: false, reason: "env_missing", discount_kwd: 0 },
      { status: 500 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { valid: false, reason: "invalid_input", discount_kwd: 0 },
      { status: 400 },
    );
  }

  const cleanPhone = normalizeKuwaitPhone(parsed.data.phone);
  if (cleanPhone.length === 8) {
    const phoneRate = checkMemoryRateLimit(`coupon:phone:${cleanPhone}`, 15, 60_000);
    if (!phoneRate.allowed) {
      return NextResponse.json(
        { valid: false, reason: "rate_limited", discount_kwd: 0 },
        { status: 429, headers: { "Retry-After": String(phoneRate.retryAfterSec) } },
      );
    }
  }

  let { data, error } = await supabase.rpc("validate_coupon", {
    p_code: parsed.data.code,
    p_subtotal: parsed.data.subtotal,
    p_phone: cleanPhone || null,
    p_has_bundle: parsed.data.hasBundle,
    p_bundle_discount: parsed.data.bundleDiscountKwd,
    p_client_ip: ip,
  });

  // Graceful fallback if remote DB is still on migration 0004 signature
  if (error?.code === "PGRST202") {
    const legacy = await supabase.rpc("validate_coupon", {
      p_code: parsed.data.code,
      p_subtotal: parsed.data.subtotal,
      p_phone: cleanPhone || null,
    });
    data = legacy.data;
    error = legacy.error;

    if (!error && data && typeof data === "object") {
      const resObj = data as Record<string, unknown>;
      const isStackable = Boolean(resObj.stackable);
      if ((parsed.data.hasBundle || parsed.data.bundleDiscountKwd > 0) && !isStackable) {
        return NextResponse.json({
          valid: false,
          reason: "non_stackable_with_bundle",
          discount_kwd: 0,
        });
      }
      const gross = parsed.data.subtotal + parsed.data.bundleDiscountKwd;
      const globalCap = roundKwd(
        (gross * STORE_CONFIG.maxTotalDiscountPercentOfSubtotal) / 100,
      );
      const remainingCap = Math.max(0, roundKwd(globalCap - parsed.data.bundleDiscountKwd));
      resObj.discount_kwd = Math.min(Number(resObj.discount_kwd ?? 0), remainingCap);
      return NextResponse.json(resObj);
    }
  }

  if (error) {
    return NextResponse.json(
      { valid: false, reason: error.message, discount_kwd: 0 },
      { status: 400 },
    );
  }

  return NextResponse.json(data);
}
