import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type {
  CreateChargeInput,
  CreateChargeResult,
  PaymentProvider,
  VerifiedWebhookEvent,
} from "@/lib/payments/types";

function parseJsonSafe(rawBody: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export class MyFatoorahPaymentProvider implements PaymentProvider {
  readonly name = "myfatoorah" as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const apiKey = process.env.MYFATOORAH_API_KEY;
    if (!apiKey) {
      throw new Error("MYFATOORAH_API_KEY is not configured.");
    }

    const baseUrl =
      process.env.MYFATOORAH_BASE_URL || "https://apitest.myfatoorah.com";

    const returnParams = new URLSearchParams({
      order: input.orderNumber,
      ...(input.publicToken ? { token: input.publicToken } : {}),
    });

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
        CallBackUrl: `${input.siteUrl}/${input.locale}/checkout/result?${returnParams.toString()}`,
        ErrorUrl: `${input.siteUrl}/${input.locale}/checkout/result?${returnParams.toString()}`,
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
        gatewayOrderId: "",
        gatewayRef: "",
        amountKwd: null,
        currency: null,
        status: "failed",
        reason: "PAYMENT_WEBHOOK_SECRET not configured",
      };
    }

    const rawParsed = parseJsonSafe(rawBody);
    if (!rawParsed) {
      return {
        verified: false,
        orderNumber: "",
        gatewayOrderId: "",
        gatewayRef: "",
        amountKwd: null,
        currency: null,
        status: "failed",
        reason: "Invalid JSON webhook payload",
      };
    }

    const sig = (request.headers.get("myfatoorah-signature") ?? "").trim();
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("base64");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    const valid =
      sigBuf.length === expBuf.length &&
      sigBuf.length > 0 &&
      crypto.timingSafeEqual(sigBuf, expBuf);

    if (!valid) {
      return {
        verified: false,
        orderNumber: "",
        gatewayOrderId: "",
        gatewayRef: "",
        amountKwd: null,
        currency: null,
        status: "failed",
        reason: "Invalid MyFatoorah signature",
        rawEvent: rawParsed,
      };
    }

    const parsed = rawParsed as {
      Data?: {
        InvoiceId?: number | string;
        CustomerReference?: string;
        TransactionStatus?: string;
        InvoiceValueInBaseCurrency?: number | string;
        InvoiceValueInDisplayCurrency?: number | string;
        DisplayCurrency?: string;
      };
    };

    const txStatus = parsed.Data?.TransactionStatus?.toUpperCase() ?? "";
    const amountRaw =
      parsed.Data?.InvoiceValueInBaseCurrency ??
      parsed.Data?.InvoiceValueInDisplayCurrency;
    const parsedAmount = amountRaw !== undefined ? Number(amountRaw) : Number.NaN;

    return {
      verified: true,
      orderNumber: parsed.Data?.CustomerReference ?? "",
      gatewayOrderId: parsed.Data?.CustomerReference ?? "",
      gatewayRef: String(parsed.Data?.InvoiceId ?? ""),
      amountKwd: Number.isFinite(parsedAmount) ? parsedAmount : null,
      currency: parsed.Data?.DisplayCurrency
        ? String(parsed.Data.DisplayCurrency).toUpperCase()
        : "KWD",
      status: txStatus === "SUCCESS" ? "paid" : "failed",
      rawEvent: rawParsed,
    };
  }
}
