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

export class TapPaymentProvider implements PaymentProvider {
  readonly name = "tap" as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const secretKey = process.env.TAP_SECRET_KEY;
    if (!secretKey) {
      throw new Error("TAP_SECRET_KEY is not configured.");
    }

    const sourceId =
      input.paymentMethod === "knet"
        ? "src_kw.knet"
        : input.paymentMethod === "apple_pay"
          ? "src_apple_pay"
          : "src_card";

    const returnParams = new URLSearchParams({
      order: input.orderNumber,
      ...(input.publicToken ? { token: input.publicToken } : {}),
    });

    const res = await fetch("https://api.tap.company/v2/charges", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: Number(input.amountKwd.toFixed(3)),
        currency: "KWD",
        reference: { order: input.orderNumber },
        customer: {
          first_name: input.customerName,
          email: input.customerEmail || undefined,
          phone: {
            country_code: "965",
            number: input.customerPhone.replace(/\D/g, "").slice(-8),
          },
        },
        source: { id: sourceId },
        post: { url: `${input.siteUrl}/api/payments/webhook` },
        redirect: {
          url: `${input.siteUrl}/${input.locale}/checkout/result?${returnParams.toString()}`,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Tap charge error: ${errText}`);
    }

    const data = (await res.json()) as {
      id?: string;
      transaction?: { url?: string };
    };

    if (!data.transaction?.url || !data.id) {
      throw new Error("Tap did not return a payment redirect URL.");
    }

    return {
      redirectUrl: data.transaction.url,
      gatewayRef: data.id,
      provider: "tap",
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

    const headerSig = (
      request.headers.get("hashstring") ??
      request.headers.get("x-tap-signature") ??
      ""
    ).trim();

    const computed = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const sigBuf = Buffer.from(headerSig);
    const expBuf = Buffer.from(computed);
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
        reason: "Invalid Tap webhook signature",
        rawEvent: rawParsed,
      };
    }

    const parsed = rawParsed as {
      id?: string;
      status?: string;
      amount?: number | string;
      currency?: string;
      reference?: { order?: string };
    };

    const parsedAmount =
      parsed.amount !== undefined ? Number(parsed.amount) : Number.NaN;

    return {
      verified: true,
      orderNumber: parsed.reference?.order ?? "",
      gatewayOrderId: parsed.reference?.order ?? "",
      gatewayRef: parsed.id ?? "",
      amountKwd: Number.isFinite(parsedAmount) ? parsedAmount : null,
      currency: parsed.currency ? String(parsed.currency).toUpperCase() : null,
      status:
        parsed.status === "CAPTURED"
          ? "paid"
          : parsed.status === "INITIATED"
            ? "pending"
            : "failed",
      rawEvent: rawParsed,
    };
  }
}
