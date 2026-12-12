import type { OtpProvider, SendOtpInput, SendOtpResult } from "@/lib/otp/types";

/**
 * WhatsApp Cloud API / Twilio adapter stub ready for go-live messaging credentials.
 */
export class WhatsAppOtpProvider implements OtpProvider {
  readonly name = "whatsapp" as const;

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const token = process.env.WHATSAPP_CLOUD_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) {
      throw new Error("WhatsApp OTP credentials are not configured.");
    }

    const to = `965${input.phone.replace(/\D/g, "").slice(-8)}`;
    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: {
          body:
            input.locale === "ar"
              ? `رمز تأكيد طلب الدفع عند الاستلام من بافيا: ${input.code}`
              : `Your Pawvia COD verification code is: ${input.code}`,
        },
      }),
    });

    if (!res.ok) {
      throw new Error("Failed to dispatch WhatsApp verification code.");
    }

    return { sent: true, provider: "whatsapp" };
  }
}
