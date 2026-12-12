import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { couponFormSchema } from "@/lib/admin/schemas";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("coupons")
    .select("*")
    .order("code", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ coupons: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = couponFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid coupon data." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const { data, error } = await auth.supabase
    .from("coupons")
    .upsert({
      ...(input.id ? { id: input.id } : {}),
      code: input.code,
      type: input.type,
      value: Number(input.value.toFixed(3)),
      min_order_kwd: Number(input.min_order_kwd.toFixed(3)),
      max_discount_kwd:
        typeof input.max_discount_kwd === "number"
          ? Number(input.max_discount_kwd.toFixed(3))
          : null,
      stackable: Boolean(input.stackable),
      max_uses: input.max_uses,
      per_customer_limit: input.per_customer_limit,
      starts_at: input.starts_at || null,
      expires_at: input.expires_at || null,
      is_active: input.is_active,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ coupon: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const schema = z.object({
    id: z.string().uuid(),
    is_active: z.boolean().optional(),
    stackable: z.boolean().optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid coupon update." }, { status: 400 });
  }

  const patchData: { is_active?: boolean; stackable?: boolean } = {};
  if (typeof parsed.data.is_active === "boolean") patchData.is_active = parsed.data.is_active;
  if (typeof parsed.data.stackable === "boolean") patchData.stackable = parsed.data.stackable;

  const { error } = await auth.supabase
    .from("coupons")
    .update(patchData)
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Coupon id required." }, { status: 400 });
  }

  const { error } = await auth.supabase.from("coupons").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
