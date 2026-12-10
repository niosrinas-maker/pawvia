import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { Database } from "@/types/db";

const updateOrderSchema = z.object({
  id: z.string().uuid(),
  status: z
    .enum(["pending", "packed", "out_for_delivery", "delivered", "cancelled"])
    .optional(),
  payment_status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
});

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ orders: data ?? [] });
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = updateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order update payload." }, { status: 400 });
  }

  const updates: Database["public"]["Tables"]["orders"]["Update"] = {};
  if (parsed.data.status) updates.status = parsed.data.status;
  if (parsed.data.payment_status) updates.payment_status = parsed.data.payment_status;

  const { error } = await auth.supabase
    .from("orders")
    .update(updates)
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
