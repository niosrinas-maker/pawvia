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

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const gatewayRef = `MOCK-${input.orderNumber}-${Date.now().toString().slice(-6)}`;
    const params = new URLSearchParams({
      order: input.orderNumber,
      ...(input.publicToken ? { token: input.publicToken } : {}),
      amount: input.amountKwd.toFixed(3),
      method: input.paymentMethod,
      ref: gatewayRef,
    });
    return {
      redirectUrl: `${input.siteUrl}/${input.locale}/checkout/mock?${params.toString()}`,
      gatewayRef,
      provider: "mock",
    };
  }

  async verifyWebhook(request: NextRequest, rawBody: string): Promise<VerifiedWebhookEvent> {
    // Always fail closed when PAYMENT_WEBHOOK_SECRET is missing.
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

    const sig = (request.headers.get("x-pawvia-signature") ?? "").trim();
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    const validSig =
      sigBuf.length === expBuf.length &&
      sigBuf.length > 0 &&
      crypto.timingSafeEqual(sigBuf, expBuf);

    if (!validSig) {
      return {
        verified: false,
        orderNumber: "",
        gatewayOrderId: "",
        gatewayRef: "",
        amountKwd: null,
        currency: null,
        status: "failed",
        reason: "Invalid webhook signature",
        rawEvent: rawParsed,
      };
    }

    const body = rawParsed as {
      orderNumber?: string;
      gatewayOrderId?: string;
      gatewayRef?: string;
      amountKwd?: number | string;
      currency?: string;
      outcome?: "paid" | "failed";
    };

    const parsedAmount =
      body.amountKwd !== undefined ? Number(body.amountKwd) : Number.NaN;

    return {
      verified: true,
      orderNumber: body.orderNumber ?? "",
      gatewayOrderId: body.gatewayOrderId ?? body.orderNumber ?? "",
      gatewayRef: body.gatewayRef ?? "",
      amountKwd: Number.isFinite(parsedAmount) ? parsedAmount : null,
      currency: body.currency ? String(body.currency).toUpperCase() : null,
      status: body.outcome === "paid" ? "paid" : "failed",
      rawEvent: rawParsed,
    };
  }
}
