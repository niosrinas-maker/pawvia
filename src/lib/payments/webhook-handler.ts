import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { validatePublicEnv } from "@/lib/env";
import { getPaymentProvider } from "@/lib/payments";
import type { PaymentProvider, VerifiedWebhookEvent } from "@/lib/payments/types";
import type { Database } from "@/types/db";

function getServiceClient() {
  const envCheck = validatePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!envCheck.ok || !envCheck.data || !serviceKey) return null;

  return createClient<Database>(envCheck.data.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function recordPaymentEvent(
  adminDb: ReturnType<typeof getServiceClient>,
  entry: {
    provider: string;
    eventType: string;
    orderNumber: string | null;
    gatewayRef: string | null;
    status: "accepted" | "rejected" | "duplicate" | "error";
    reason: string | null;
    amountKwd: number | null;
    currency: string | null;
    rawPayload: Record<string, unknown>;
  },
): Promise<{ duplicateKey: boolean }> {
  if (!adminDb) return { duplicateKey: false };
  try {
    const { error } = await adminDb.from("payment_events").insert({
      provider: entry.provider,
      event_type: entry.eventType,
      order_number: entry.orderNumber,
      gateway_ref: entry.gatewayRef,
      status: entry.status,
      reason: entry.reason,
      amount_kwd: entry.amountKwd,
      currency: entry.currency,
      raw_payload: entry.rawPayload,
    });
    if (error?.code === "23505") {
      return { duplicateKey: true };
    }
  } catch {
    // Graceful when 0010 payment_events table is not applied yet
  }
  return { duplicateKey: false };
}

export async function processWebhookEvent(
  provider: PaymentProvider,
  event: VerifiedWebhookEvent,
): Promise<NextResponse> {
  if (!event.verified || !event.orderNumber) {
    const adminDb = getServiceClient();
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_verification_failed",
      orderNumber: event.orderNumber || null,
      gatewayRef: event.gatewayRef || null,
      status: "rejected",
      reason: event.reason ?? "Webhook verification failed",
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json(
      { error: event.reason ?? "Webhook verification failed." },
      { status: 401 },
    );
  }

  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for webhook processing." },
      { status: 503 },
    );
  }

  const { data: existingOrder, error: findErr } = await adminDb
    .from("orders")
    .select("id, order_number, total_kwd, payment_status, status, gateway_ref, expires_at")
    .eq("order_number", event.orderNumber)
    .maybeSingle();

  if (findErr || !existingOrder) {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_order_not_found",
      orderNumber: event.orderNumber,
      gatewayRef: event.gatewayRef || null,
      status: "rejected",
      reason: "Order not found",
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  // Idempotent on gateway_ref or already-finalized payment_status
  if (
    existingOrder.payment_status === "paid" ||
    existingOrder.payment_status === "failed" ||
    existingOrder.payment_status === "refunded" ||
    (event.gatewayRef && existingOrder.gateway_ref === event.gatewayRef)
  ) {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: `webhook_${event.status}`,
      orderNumber: existingOrder.order_number,
      gatewayRef: event.gatewayRef ? `${event.gatewayRef}:dup:${Date.now()}` : null,
      status: "duplicate",
      reason: "Order already finalized or gateway_ref already processed",
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({
      ok: true,
      idempotent: true,
      status: existingOrder.payment_status,
    });
  }

  // Verify gateway order ID, currency, and amount strictly against the DB order
  if (!event.gatewayRef) {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_missing_gateway_ref",
      orderNumber: existingOrder.order_number,
      gatewayRef: null,
      status: "rejected",
      reason: "Missing gateway_ref",
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({ error: "Missing gateway_ref." }, { status: 400 });
  }

  if (event.gatewayOrderId && event.gatewayOrderId !== existingOrder.order_number) {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_order_mismatch",
      orderNumber: existingOrder.order_number,
      gatewayRef: event.gatewayRef,
      status: "rejected",
      reason: `Gateway order mismatch (${event.gatewayOrderId})`,
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({ error: "Gateway order id mismatch." }, { status: 400 });
  }

  if (event.currency !== "KWD") {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_currency_mismatch",
      orderNumber: existingOrder.order_number,
      gatewayRef: event.gatewayRef,
      status: "rejected",
      reason: `Currency mismatch (${event.currency ?? "missing"})`,
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({ error: "Invalid currency; expected KWD." }, { status: 400 });
  }

  const orderTotal = Number(existingOrder.total_kwd);
  if (
    event.amountKwd === null ||
    !Number.isFinite(event.amountKwd) ||
    Math.abs(event.amountKwd - orderTotal) > 0.001
  ) {
    await recordPaymentEvent(adminDb, {
      provider: provider.name,
      eventType: "webhook_amount_mismatch",
      orderNumber: existingOrder.order_number,
      gatewayRef: event.gatewayRef,
      status: "rejected",
      reason: `Amount mismatch (got ${String(event.amountKwd)}, expected ${orderTotal.toFixed(3)})`,
      amountKwd: event.amountKwd,
      currency: event.currency,
      rawPayload: event.rawEvent ?? {},
    });
    return NextResponse.json({ error: "Payment amount mismatch." }, { status: 400 });
  }

  // Only transition pending -> paid/failed
  if (event.status === "pending") {
    return NextResponse.json({ ok: true, status: "pending" });
  }

  const { duplicateKey } = await recordPaymentEvent(adminDb, {
    provider: provider.name,
    eventType: `webhook_${event.status}`,
    orderNumber: existingOrder.order_number,
    gatewayRef: event.gatewayRef,
    status: "accepted",
    reason: null,
    amountKwd: event.amountKwd,
    currency: event.currency,
    rawPayload: event.rawEvent ?? {},
  });

  if (duplicateKey) {
    return NextResponse.json({ ok: true, idempotent: true, status: existingOrder.payment_status });
  }

  const nextOrderStatus =
    event.status === "paid"
      ? existingOrder.status === "awaiting_payment"
        ? "pending"
        : existingOrder.status
      : existingOrder.status === "awaiting_payment"
        ? "cancelled"
        : existingOrder.status;

  const { error: updateErr, data: updated } = await adminDb
    .from("orders")
    .update({
      payment_status: event.status,
      status: nextOrderStatus,
      gateway_ref: event.gatewayRef,
    })
    .eq("id", existingOrder.id)
    .eq("payment_status", "pending")
    .select("id, payment_status")
    .maybeSingle();

  if (updateErr) {
    if (updateErr.code === "23505") {
      return NextResponse.json({ ok: true, idempotent: true, status: existingOrder.payment_status });
    }
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ ok: true, idempotent: true, status: existingOrder.payment_status });
  }

  // If payment failed on awaiting_payment, also release any held stock immediately via RPC if needed
  if (event.status === "failed" && existingOrder.status === "awaiting_payment") {
    try {
      await adminDb.rpc("release_expired_order_holds");
    } catch {
      // Optional
    }
  }

  return NextResponse.json({
    ok: true,
    status: event.status,
    gatewayRef: event.gatewayRef,
  });
}

export async function handleIncomingPaymentWebhook(request: NextRequest): Promise<NextResponse> {
  // Fail closed when PAYMENT_WEBHOOK_SECRET is missing
  if (!process.env.PAYMENT_WEBHOOK_SECRET?.trim()) {
    return NextResponse.json(
      { error: "PAYMENT_WEBHOOK_SECRET is not configured; webhook rejected." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  if (!rawBody) {
    return NextResponse.json({ error: "Empty webhook payload." }, { status: 400 });
  }

  const provider = getPaymentProvider();
  const event = await provider.verifyWebhook(request, rawBody);
  return processWebhookEvent(provider, event);
}
