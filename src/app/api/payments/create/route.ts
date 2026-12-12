import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProvider, isProductionMockBlocked } from "@/lib/payments";
import { checkMemoryRateLimit, getClientIp } from "@/lib/rate-limit";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { OrderRow } from "@/types/db";

const createChargeBodySchema = z.object({
  orderNumber: z.string().trim().min(4),
  token: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
  paymentMethod: z.enum(["knet", "apple_pay", "card"]),
  locale: z.enum(["en", "ar"]).optional().default("en"),
});

export async function POST(request: NextRequest) {
  // Production mock guard: never allow unconfigured/mock online charges in production
  if (isProductionMockBlocked()) {
    return NextResponse.json(
      {
        error: "Online payment gateways are currently unavailable. Please choose Cash on Delivery or WhatsApp ordering.",
        code: "mock_blocked_in_production",
      },
      { status: 503 },
    );
  }

  const ip = getClientIp(request);
  const ipRate = checkMemoryRateLimit(`pay_create:ip:${ip}`, 20, 60_000);
  if (!ipRate.allowed) {
    return NextResponse.json(
      { error: "Too many payment attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSec) } },
    );
  }

  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createChargeBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payment request." },
      { status: 400 },
    );
  }

  let { data: orderData, error } = await supabase.rpc("get_order_public", {
    p_order_number: parsed.data.orderNumber,
    p_token: parsed.data.token || null,
    p_client_ip: ip,
  });

  if (error?.code === "PGRST202" && parsed.data.phone) {
    const legacy = await supabase.rpc("get_order_public", {
      p_order_number: parsed.data.orderNumber,
      p_token: parsed.data.phone,
    });
    orderData = legacy.data;
    error = legacy.error;
  }

  const order = orderData as OrderRow | null;
  if (error || !order || !order.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.payment_status === "paid") {
    const query = order.public_token
      ? `token=${encodeURIComponent(order.public_token)}`
      : `phone=${encodeURIComponent(order.phone)}`;
    return NextResponse.json({
      alreadyPaid: true,
      redirectUrl: `/${parsed.data.locale}/orders/${encodeURIComponent(order.order_number)}?${query}`,
    });
  }

  if (
    order.status === "cancelled" ||
    (order.expires_at && new Date(order.expires_at).getTime() <= Date.now())
  ) {
    return NextResponse.json(
      { error: "Order hold has expired or was cancelled. Please place a new order." },
      { status: 410 },
    );
  }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    request.nextUrl.origin ||
    "http://localhost:3000";

  const provider = getPaymentProvider();
  try {
    const charge = await provider.createCharge({
      orderId: order.id,
      orderNumber: order.order_number,
      publicToken: order.public_token || parsed.data.token,
      amountKwd: Number(order.total_kwd),
      customerName: order.customer_name,
      customerPhone: order.phone,
      customerEmail: order.email,
      paymentMethod: parsed.data.paymentMethod,
      locale: parsed.data.locale,
      siteUrl,
    });

    return NextResponse.json(charge);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment initiation failed." },
      { status: 502 },
    );
  }
}
