import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { STORE_CONFIG } from "@/lib/config";
import {
  createOtpChallengeToken,
  generateSixDigitOtp,
  getOtpProvider,
  verifyOtpChallengeToken,
} from "@/lib/otp";
import { checkMemoryRateLimit, getClientIp, normalizeKuwaitPhone } from "@/lib/rate-limit";
import { createSessionServerClient } from "@/lib/supabase/server";

const codOtpSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check"),
    phone: z.string().trim().min(8),
    totalKwd: z.number().min(0),
  }),
  z.object({
    action: z.literal("send"),
    phone: z.string().trim().min(8),
    locale: z.enum(["en", "ar"]).optional().default("en"),
    channel: z.enum(["whatsapp", "sms", "mock"]).optional().default("whatsapp"),
  }),
  z.object({
    action: z.literal("verify"),
    phone: z.string().trim().min(8),
    challengeToken: z.string().min(10),
    code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit verification code"),
  }),
]);

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const ipRate = checkMemoryRateLimit(`cod_otp:ip:${ip}`, 20, 300_000);
  if (!ipRate.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSec) } },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = codOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OTP request." },
      { status: 400 },
    );
  }

  const cleanPhone = normalizeKuwaitPhone(parsed.data.phone);
  if (cleanPhone.length !== 8) {
    return NextResponse.json({ error: "Kuwait phone must be 8 digits." }, { status: 400 });
  }

  if (parsed.data.action === "check") {
    if (!STORE_CONFIG.codOtpEnabled || parsed.data.totalKwd < STORE_CONFIG.codOtpThresholdKwd) {
      return NextResponse.json({ otpRequired: false, isFirstTime: false });
    }

    let isFirstTime = true;
    const supabase = await createSessionServerClient();
    if (supabase) {
      try {
        const { data } = await supabase.rpc("is_first_time_cod", { p_phone: cleanPhone });
        if (typeof data === "boolean") {
          isFirstTime = data;
        }
      } catch {
        // Keep safe default
      }
    }

    return NextResponse.json({
      otpRequired: isFirstTime,
      isFirstTime,
      thresholdKwd: STORE_CONFIG.codOtpThresholdKwd,
    });
  }

  const phoneRate = checkMemoryRateLimit(`cod_otp:phone:${cleanPhone}`, 5, 300_000);
  if (!phoneRate.allowed) {
    return NextResponse.json(
      { error: "Too many verification codes sent to this number. Wait 5 minutes." },
      { status: 429, headers: { "Retry-After": String(phoneRate.retryAfterSec) } },
    );
  }

  if (parsed.data.action === "send") {
    const code = generateSixDigitOtp();
    const provider = getOtpProvider();
    const sent = await provider.sendOtp({
      phone: cleanPhone,
      code,
      locale: parsed.data.locale,
      channel: parsed.data.channel,
    });
    const challengeToken = createOtpChallengeToken(cleanPhone, code, 300);

    return NextResponse.json({
      sent: sent.sent,
      provider: sent.provider,
      challengeToken,
      ...(sent.devHintCode ? { devHintCode: sent.devHintCode } : {}),
    });
  }

  const result = verifyOtpChallengeToken(
    parsed.data.challengeToken,
    cleanPhone,
    parsed.data.code,
  );
  if (!result.valid || !result.verifiedToken) {
    return NextResponse.json({ verified: false, error: "Invalid or expired code." }, { status: 400 });
  }

  return NextResponse.json({
    verified: true,
    verifiedToken: result.verifiedToken,
  });
}
