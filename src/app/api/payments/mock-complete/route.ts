import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProviderName, isProductionMockBlocked } from "@/lib/payments";
import { MockPaymentProvider } from "@/lib/payments/mock";
import { processWebhookEvent } from "@/lib/payments/webhook-handler";

const mockCompleteSchema = z.object({
  orderNumber: z.string().trim().min(4),
  gatewayRef: z.string().trim().min(2),
  amountKwd: z.number().min(0),
  outcome: z.enum(["paid", "failed"]),
});

/**
 * Dev/Sandbox helper invoked by /checkout/mock so the browser never handles
 * PAYMENT_WEBHOOK_SECRET. Strictly forbidden in production or when live gateway is active.
 */
export async function POST(request: NextRequest) {
  if (
    process.env.NODE_ENV === "production" ||
    isProductionMockBlocked() ||
    getPaymentProviderName() !== "mock"
  ) {
    return NextResponse.json(
      { error: "Mock sandbox completion is disabled in production." },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = mockCompleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid mock payload." }, { status: 400 });
  }

  const { orderNumber, gatewayRef, amountKwd, outcome } = parsed.data;
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  // If webhook secret & service role are present locally, exercise the full signed webhook pipeline
  if (secret && serviceKey) {
    const rawPayload = {
      orderNumber,
      gatewayOrderId: orderNumber,
      gatewayRef,
      amountKwd,
      currency: "KWD",
      outcome,
    };
    const rawBody = JSON.stringify(rawPayload);
    const sig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const signedRequest = new NextRequest(request.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-pawvia-signature": sig,
      },
      body: rawBody,
    });
    const provider = new MockPaymentProvider();
    const verified = await provider.verifyWebhook(signedRequest, rawBody);
    return processWebhookEvent(provider, verified);
  }

  // Local dev fallback when PAYMENT_WEBHOOK_SECRET / SUPABASE_SERVICE_ROLE_KEY are absent
  return NextResponse.json({
    ok: true,
    simulatedLocally: true,
    orderNumber,
    status: outcome,
  });
}
