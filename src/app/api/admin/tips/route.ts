import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { petTipFormSchema } from "@/lib/admin/schemas";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("pet_tips")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ tips: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = petTipFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid pet tip payload." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const { data, error } = await auth.supabase
    .from("pet_tips")
    .upsert({
      ...(input.id ? { id: input.id } : {}),
      title_en: input.title_en,
      title_ar: input.title_ar,
      body_en: input.body_en,
      body_ar: input.body_ar,
      image_url: input.image_url || null,
      cta_label_en: input.cta_label_en,
      cta_label_ar: input.cta_label_ar,
      cta_href: input.cta_href,
      sort_order: input.sort_order,
      is_active: input.is_active,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("collection-counts", "max");
  return NextResponse.json({ tip: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const schema = z.object({ id: z.string().uuid(), is_active: z.boolean() });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid pet tip update." }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from("pet_tips")
    .update({ is_active: parsed.data.is_active })
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Pet tip id required." }, { status: 400 });
  }

  const { error } = await auth.supabase.from("pet_tips").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true });
}
