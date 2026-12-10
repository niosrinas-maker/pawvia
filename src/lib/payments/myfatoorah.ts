import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type {
  CreateChargeInput,
  CreateChargeResult,
  PaymentProvider,
  VerifiedWebhookEvent,
} from "@/lib/payments/types";

export class MyFatoorahPaymentProvider implements PaymentProvider {
  readonly name = "myfatoorah" as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const apiKey = process.env.MYFATOORAH_API_KEY;
    if (!apiKey) {
      throw new Error("MYFATOORAH_API_KEY is not configured.");
    }

    const baseUrl =
      process.env.MYFATOORAH_BASE_URL || "https://apitest.myfatoorah.com";

    const res = await fetch(`${baseUrl}/v2/SendPayment`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        NotificationOption: "LNK",
        InvoiceValue: Number(input.amountKwd.toFixed(3)),
        DisplayCurrencyIso: "KWD",
        CustomerName: input.customerName,
        CustomerMobile: input.customerPhone.replace(/\D/g, "").slice(-8),
        CustomerEmail: input.customerEmail || undefined,
        CustomerReference: input.orderNumber,
        Language: input.locale === "ar" ? "AR" : "EN",
        CallBackUrl: `${input.siteUrl}/${input.locale}/checkout/result?order=${encodeURIComponent(
          input.orderNumber,
        )}&phone=${encodeURIComponent(input.customerPhone)}&status=success`,
        ErrorUrl: `${input.siteUrl}/${input.locale}/checkout/result?order=${encodeURIComponent(
          input.orderNumber,
        )}&phone=${encodeURIComponent(input.customerPhone)}&status=failed`,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`MyFatoorah error: ${errText}`);
    }

    const payload = (await res.json()) as {
      IsSuccess?: boolean;
      Data?: { InvoiceId?: number; InvoiceURL?: string };
    };

    if (!payload.IsSuccess || !payload.Data?.InvoiceURL) {
      throw new Error("MyFatoorah did not return an invoice URL.");
    }

    return {
      redirectUrl: payload.Data.InvoiceURL,
      gatewayRef: String(payload.Data.InvoiceId ?? input.orderNumber),
      provider: "myfatoorah",
    };
  }

  async verifyWebhook(request: NextRequest, rawBody: string): Promise<VerifiedWebhookEvent> {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) {
      return {
        verified: false,
        orderNumber: "",
        gatewayRef: "",
        status: "failed",
        reason: "PAYMENT_WEBHOOK_SECRET not configured",
      };
    }

    const sig = request.headers.get("myfatoorah-signature") ?? "";
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("base64");
    const valid =
      sig.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));

    if (!valid) {
      return {
        verified: false,
        orderNumber: "",
        gatewayRef: "",
        status: "failed",
        reason: "Invalid MyFatoorah signature",
      };
    }

    const parsed = JSON.parse(rawBody) as {
      Data?: {
        InvoiceId?: number;
        CustomerReference?: string;
        TransactionStatus?: string;
      };
    };

    const txStatus = parsed.Data?.TransactionStatus?.toUpperCase() ?? "";
    return {
      verified: true,
      orderNumber: parsed.Data?.CustomerReference ?? "",
      gatewayRef: String(parsed.Data?.InvoiceId ?? ""),
      status: txStatus === "SUCCESS" ? "paid" : "failed",
    };
  }
}
