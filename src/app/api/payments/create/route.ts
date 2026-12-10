import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProvider } from "@/lib/payments";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { OrderRow } from "@/types/db";

const createChargeBodySchema = z.object({
  orderNumber: z.string().trim().min(4),
  phone: z.string().trim().optional().default(""),
  paymentMethod: z.enum(["knet", "apple_pay", "card"]),
  locale: z.enum(["en", "ar"]).optional().default("en"),
});

export async function POST(request: NextRequest) {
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

  const { data: orderData, error } = await supabase.rpc("get_order_public", {
    p_order_number: parsed.data.orderNumber,
    p_phone: parsed.data.phone,
  });

  const order = orderData as OrderRow | null;
  if (error || !order || !order.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.payment_status === "paid") {
    return NextResponse.json({
      alreadyPaid: true,
      redirectUrl: `/${parsed.data.locale}/orders/${encodeURIComponent(order.order_number)}?phone=${encodeURIComponent(order.phone)}`,
    });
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
