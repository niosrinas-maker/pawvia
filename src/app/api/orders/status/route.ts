import { NextRequest, NextResponse } from "next/server";
import { checkMemoryRateLimit, getClientIp } from "@/lib/rate-limit";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { OrderRow } from "@/types/db";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const orderNumber = sp.get("order")?.trim() ?? "";
  const token = sp.get("token")?.trim() ?? "";

  if (!orderNumber) {
    return NextResponse.json({ error: "order parameter is required" }, { status: 400 });
  }

  const ip = getClientIp(request);
  const ipRate = checkMemoryRateLimit(`order_status:ip:${ip}`, 40, 60_000);
  const orderRate = checkMemoryRateLimit(`order_status:ord:${orderNumber}`, 30, 60_000);
  if (!ipRate.allowed || !orderRate.allowed) {
    return NextResponse.json(
      { error: "Too many status requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": "15" } },
    );
  }

  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const { data, error } = await supabase.rpc("get_order_public", {
    p_order_number: orderNumber,
    p_token: token || null,
    p_client_ip: ip,
  });

  if (error) {
    if (error.message?.toLowerCase().includes("too many")) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429 });
    }
    return NextResponse.json({ error: "Order lookup failed" }, { status: 404 });
  }

  const order = data as OrderRow | null;
  if (!order || !order.id) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  return NextResponse.json({
    order_number: order.order_number,
    status: order.status,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    total_kwd: order.total_kwd,
    expires_at: order.expires_at ?? null,
    public_token: order.public_token ?? null,
  });
}
