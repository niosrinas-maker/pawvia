import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type {
  CreateChargeInput,
  CreateChargeResult,
  PaymentProvider,
  VerifiedWebhookEvent,
} from "@/lib/payments/types";

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const gatewayRef = `MOCK-${input.orderNumber}-${Date.now().toString().slice(-6)}`;
    const params = new URLSearchParams({
      order: input.orderNumber,
      phone: input.customerPhone,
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
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (secret) {
      const sig = request.headers.get("x-pawvia-signature") ?? "";
      const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
      const validSig =
        sig.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
      if (!validSig) {
        return {
          verified: false,
          orderNumber: "",
          gatewayRef: "",
          status: "failed",
          reason: "Invalid webhook signature",
        };
      }
    }

    const body = JSON.parse(rawBody) as {
      orderNumber?: string;
      gatewayRef?: string;
      outcome?: "paid" | "failed";
    };

    return {
      verified: true,
      orderNumber: body.orderNumber ?? "",
      gatewayRef: body.gatewayRef ?? `MOCK-${Date.now()}`,
      status: body.outcome === "paid" ? "paid" : "failed",
    };
  }
}
