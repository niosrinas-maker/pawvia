import crypto from "node:crypto";
import { MockOtpProvider } from "@/lib/otp/mock";
import type { OtpProvider } from "@/lib/otp/types";
import { WhatsAppOtpProvider } from "@/lib/otp/whatsapp";

function getOtpSecret(): string {
  const configured =
    process.env.COD_OTP_SECRET?.trim() ||
    process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("COD OTP signing secret is not configured in production.");
  }
  return "pawvia-dev-otp-secret";
}

export function getOtpProvider(): OtpProvider {
  const provider = (process.env.COD_OTP_PROVIDER ?? "mock").trim().toLowerCase();
  if (provider === "whatsapp" && process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return new WhatsAppOtpProvider();
  }
  return new MockOtpProvider();
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function createOtpChallengeToken(phone: string, code: string, ttlSeconds = 300): string {
  const cleanPhone = phone.replace(/\D/g, "").slice(-8);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${cleanPhone}.${code}.${exp}`;
  const sig = crypto.createHmac("sha256", getOtpSecret()).update(payload).digest("hex");
  return Buffer.from(`${cleanPhone}.${exp}.${sig}`).toString("base64url");
}

export function verifyOtpChallengeToken(
  challengeToken: string,
  phone: string,
  submittedCode: string,
): { valid: boolean; verifiedToken?: string } {
  try {
    const decoded = Buffer.from(challengeToken, "base64url").toString("utf8");
    const [tokenPhone, expStr, sig] = decoded.split(".");
    const cleanPhone = phone.replace(/\D/g, "").slice(-8);
    const exp = Number(expStr);
    if (!tokenPhone || tokenPhone !== cleanPhone || !Number.isFinite(exp) || Date.now() / 1000 > exp) {
      return { valid: false };
    }

    const payload = `${cleanPhone}.${submittedCode.trim()}.${exp}`;
    const expectedSig = crypto.createHmac("sha256", getOtpSecret()).update(payload).digest("hex");
    const sigBuf = Buffer.from(sig ?? "");
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false };
    }

    const verifiedExp = Math.floor(Date.now() / 1000) + 900;
    const verifiedPayload = `verified.${cleanPhone}.${verifiedExp}`;
    const verifiedSig = crypto
      .createHmac("sha256", getOtpSecret())
      .update(verifiedPayload)
      .digest("hex");

    return {
      valid: true,
      verifiedToken: Buffer.from(`${cleanPhone}.${verifiedExp}.${verifiedSig}`).toString("base64url"),
    };
  } catch {
    return { valid: false };
  }
}

export function isValidVerifiedCodToken(verifiedToken: string | undefined, phone: string): boolean {
  if (!verifiedToken) return false;
  try {
    const decoded = Buffer.from(verifiedToken, "base64url").toString("utf8");
    const [tokenPhone, expStr, sig] = decoded.split(".");
    const cleanPhone = phone.replace(/\D/g, "").slice(-8);
    const exp = Number(expStr);
    if (!tokenPhone || tokenPhone !== cleanPhone || !Number.isFinite(exp) || Date.now() / 1000 > exp) {
      return false;
    }
    const verifiedPayload = `verified.${cleanPhone}.${exp}`;
    const expectedSig = crypto
      .createHmac("sha256", getOtpSecret())
      .update(verifiedPayload)
      .digest("hex");
    const sigBuf = Buffer.from(sig ?? "");
    const expBuf = Buffer.from(expectedSig);
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}
