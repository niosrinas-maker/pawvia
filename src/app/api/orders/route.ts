import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { transactionalEmailService } from "@/lib/email";
import { createSessionServerClient } from "@/lib/supabase/server";

const createOrderRequestSchema = z.object({
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        qty: z.number().int().min(1).max(50),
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
  payment_method: z.enum(["knet", "apple_pay", "card", "cod", "whatsapp"]),
  coupon_code: z.string().trim().optional().nullable(),
  credit_used_kwd: z.number().min(0).optional().default(0),
  notes: z.string().trim().optional(),
  locale: z.enum(["en", "ar"]).optional().default("en"),
});

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid checkout payload." },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const { data, error } = await supabase.rpc("create_order", {
    payload: {
      items: payload.items,
      customer_name: payload.customer_name,
      phone: payload.phone,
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
      payment_method: payload.payment_method,
      coupon_code: payload.coupon_code || null,
      credit_used_kwd: payload.credit_used_kwd ?? 0,
      notes: payload.notes || null,
    },
  });

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Could not create order." },
      { status: 400 },
    );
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
