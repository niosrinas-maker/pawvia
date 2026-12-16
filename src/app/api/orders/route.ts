import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { STORE_CONFIG } from "@/lib/config";
import { transactionalEmailService } from "@/lib/email";
import { classifyOrderFailureReason, logFailedCreateOrder } from "@/lib/monitoring";
import { isValidVerifiedCodToken } from "@/lib/otp";
import { isProductionMockBlocked } from "@/lib/payments";
import { checkMemoryRateLimit, getClientIp, normalizeKuwaitPhone } from "@/lib/rate-limit";
import { createSessionServerClient } from "@/lib/supabase/server";

const createOrderRequestSchema = z.object({
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        qty: z.number().int().min(1).max(50),
        purchase_type: z.enum(["one_time", "subscription"]).optional().default("one_time"),
        interval_weeks: z.union([z.literal(2), z.literal(4), z.literal(6)]).optional(),
      }),
    )
    .min(1),
  customer_name: z.string().trim().min(2),
  phone: z.string().trim().regex(/^\d{8}$/, "Kuwait phone must be 8 digits"),
  email: z.string().trim().email().optional().or(z.literal("")),
  governorate: z.string().trim().min(2),
  area: z.string().trim().min(2),
  block: z.string().trim().min(1),
  street: z.string().trim().min(1),
  avenue: z.string().trim().optional(),
  house_building: z.string().trim().min(1),
  floor_flat: z.string().trim().optional(),
  paci_number: z
    .string()
    .trim()
    .regex(/^(\d{8})?$/, "PACI must be 8 digits")
    .optional(),
  map_lat: z.number().nullable().optional(),
  map_lng: z.number().nullable().optional(),
  delivery_type: z.enum(["standard", "express", "scheduled"]),
  delivery_slot: z.string().trim().optional(),
  express_requested: z.boolean().optional(),
  payment_method: z.enum(["knet", "apple_pay", "card", "cod", "whatsapp"]),
  coupon_code: z.string().trim().optional().nullable(),
  credit_used_kwd: z.number().min(0).optional().default(0),
  cod_otp_token: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  locale: z.enum(["en", "ar"]).optional().default("en"),
});

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  const ipRate = checkMemoryRateLimit(`create_order:ip:${clientIp}`, 15, 60_000);
  if (!ipRate.allowed) {
    await logFailedCreateOrder({ reasonCode: "rate_limited", httpStatus: 429 });
    return NextResponse.json(
      { error: "Too many order attempts. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSec) } },
    );
  }

  const supabase = await createSessionServerClient();
  if (!supabase) {
    await logFailedCreateOrder({ reasonCode: "server_error", httpStatus: 500 });
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "Invalid checkout payload.";
    await logFailedCreateOrder({
      reasonCode: classifyOrderFailureReason(firstMsg),
      httpStatus: 400,
    });
    return NextResponse.json({ error: firstMsg }, { status: 400 });
  }

  const payload = parsed.data;
  const cleanPhone = normalizeKuwaitPhone(payload.phone);

  // Block online gateway orders in production when gateway keys are absent or mock
  if (
    isProductionMockBlocked() &&
    (payload.payment_method === "knet" ||
      payload.payment_method === "apple_pay" ||
      payload.payment_method === "card")
  ) {
    await logFailedCreateOrder({
      reasonCode: "invalid_payload",
      httpStatus: 503,
      paymentMethod: payload.payment_method,
      deliveryType: payload.delivery_type,
      itemCount: payload.items.length,
      hasCoupon: Boolean(payload.coupon_code),
    });
    return NextResponse.json(
      { error: "Online payment gateways are currently unavailable. Choose COD or WhatsApp." },
      { status: 503 },
    );
  }

  // Optional first-time COD OTP enforcement above threshold
  if (STORE_CONFIG.codOtpEnabled && payload.payment_method === "cod") {
    const tokenOk = isValidVerifiedCodToken(payload.cod_otp_token, cleanPhone);
    if (!tokenOk) {
      let isFirstTime = true;
      try {
        const { data: firstTimeFlag } = await supabase.rpc("is_first_time_cod", {
          p_phone: cleanPhone,
        });
        if (typeof firstTimeFlag === "boolean") {
          isFirstTime = firstTimeFlag;
        }
      } catch {
        // Default safely when RPC not yet migrated
      }

      if (isFirstTime) {
        // Compute rough merchandise sum from variants/products to verify threshold server-side
        const { data: variantRows } = await supabase
          .from("product_variants")
          .select("id, product_id")
          .in(
            "id",
            payload.items.map((i) => i.variant_id),
          );
        const prodIds = Array.from(
          new Set((variantRows ?? []).map((v) => v.product_id as string)),
        );
        let estimatedTotal = 0;
        if (prodIds.length > 0) {
          const { data: prodRows } = await supabase
            .from("products")
            .select("id, price_kwd, sale_price_kwd")
            .in("id", prodIds);
          const priceByProd = new Map<string, number>();
          for (const p of prodRows ?? []) {
            const unit =
              typeof p.sale_price_kwd === "number" && p.sale_price_kwd < p.price_kwd
                ? p.sale_price_kwd
                : p.price_kwd;
            priceByProd.set(p.id as string, Number(unit));
          }
          const prodByVar = new Map<string, string>();
          for (const v of variantRows ?? []) {
            prodByVar.set(v.id as string, v.product_id as string);
          }
          for (const item of payload.items) {
            const pid = prodByVar.get(item.variant_id);
            estimatedTotal += (pid ? (priceByProd.get(pid) ?? 0) : 0) * item.qty;
          }
        }

        if (estimatedTotal >= STORE_CONFIG.codOtpThresholdKwd) {
          await logFailedCreateOrder({
            reasonCode: "otp_required",
            httpStatus: 403,
            paymentMethod: payload.payment_method,
            deliveryType: payload.delivery_type,
            itemCount: payload.items.length,
            hasCoupon: Boolean(payload.coupon_code),
          });
          return NextResponse.json(
            {
              error: "WhatsApp/SMS OTP verification is required for first-time COD orders above the threshold.",
              code: "cod_otp_required",
            },
            { status: 403 },
          );
        }
      }
    }
  }

  const { data, error } = await supabase.rpc("create_order", {
    payload: {
      items: payload.items,
      customer_name: payload.customer_name,
      phone: cleanPhone,
      email: payload.email || null,
      governorate: payload.governorate,
      area: payload.area,
      block: payload.block,
      street: payload.street,
      avenue: payload.avenue || null,
      house_building: payload.house_building,
      floor_flat: payload.floor_flat || null,
      paci_number: payload.paci_number || null,
      map_lat: payload.map_lat ?? null,
      map_lng: payload.map_lng ?? null,
      delivery_type: payload.delivery_type,
      delivery_slot: payload.delivery_slot || null,
      express_requested: payload.express_requested ?? payload.delivery_type === "express",
      payment_method: payload.payment_method,
      coupon_code: payload.coupon_code || null,
      credit_used_kwd: payload.credit_used_kwd ?? 0,
      notes: payload.notes || null,
      client_ip: clientIp,
    },
  });

  if (error || !data) {
    const msg = error?.message ?? "Could not create order.";
    const reasonCode = classifyOrderFailureReason(msg);
    await logFailedCreateOrder({
      reasonCode,
      httpStatus: 400,
      paymentMethod: payload.payment_method,
      deliveryType: payload.delivery_type,
      itemCount: payload.items.length,
      hasCoupon: Boolean(payload.coupon_code),
    });
    return NextResponse.json({ error: msg, code: reasonCode }, { status: 400 });
  }

  const orderResult = data as {
    order_number?: string;
    total_kwd?: number;
  };

  if (payload.email && orderResult.order_number) {
    await transactionalEmailService.sendOrderConfirmation({
      orderNumber: orderResult.order_number,
      toEmail: payload.email,
      customerName: payload.customer_name,
      totalKwd: Number(orderResult.total_kwd ?? 0),
      locale: payload.locale,
    });
  }

  return NextResponse.json({ order: data });
}
