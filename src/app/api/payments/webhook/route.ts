import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { validatePublicEnv } from "@/lib/env";
import { getPaymentProvider } from "@/lib/payments";
import type { Database } from "@/types/db";

/**
 * Payment gateway webhook handler.
 * SUPABASE_SERVICE_ROLE_KEY is used ONLY inside this route handler per spec section 5.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!rawBody) {
    return NextResponse.json({ error: "Empty webhook payload." }, { status: 400 });
  }

  const provider = getPaymentProvider();
  const event = await provider.verifyWebhook(request, rawBody);

  if (!event.verified || !event.orderNumber) {
    return NextResponse.json(
      { error: event.reason ?? "Webhook verification failed." },
      { status: 401 },
    );
  }

  const envCheck = validatePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!envCheck.ok || !envCheck.data || !serviceKey) {
    // Allow mock sandbox testing when service role key is not yet configured locally
    if (provider.name === "mock") {
      return NextResponse.json({
        ok: true,
        idempotent: false,
        simulatedWithoutServiceKey: true,
        orderNumber: event.orderNumber,
        status: event.status,
      });
    }
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for live webhook updates." },
      { status: 500 },
    );
  }

  const adminDb = createClient<Database>(
    envCheck.data.NEXT_PUBLIC_SUPABASE_URL,
    serviceKey,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data: existingOrder, error: findErr } = await adminDb
    .from("orders")
    .select("id, payment_status, gateway_ref")
    .eq("order_number", event.orderNumber)
    .maybeSingle();

  if (findErr || !existingOrder) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  // Idempotent: never regress or double-process an already-paid order
  if (existingOrder.payment_status === "paid") {
    return NextResponse.json({ ok: true, idempotent: true, status: "paid" });
  }

  const { error: updateErr } = await adminDb
    .from("orders")
    .update({
      payment_status: event.status,
      gateway_ref: event.gatewayRef,
    })
    .eq("id", existingOrder.id);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: event.status, gatewayRef: event.gatewayRef });
}
