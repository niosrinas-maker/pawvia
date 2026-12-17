import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { collectionFormSchema } from "@/lib/admin/schemas";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("collections")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ collections: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = collectionFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid collection payload." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const { data, error } = await auth.supabase
    .from("collections")
    .upsert(
      {
        ...(input.id ? { id: input.id } : {}),
        slug: input.slug,
        title_en: input.title_en,
        title_ar: input.title_ar,
        hook_en: input.hook_en,
        hook_ar: input.hook_ar,
        image_url: input.image_url || null,
        filter: input.filter,
        href: input.href || null,
        bento_size: input.bento_size,
        sort_order: input.sort_order,
        is_active: input.is_active,
      },
      { onConflict: "slug" },
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("collection-counts", "max");
  revalidateTag("catalog-counts", "max");
  return NextResponse.json({ collection: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const schema = z.object({ id: z.string().uuid(), is_active: z.boolean() });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid collection update." }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from("collections")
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
    return NextResponse.json({ error: "Collection id required." }, { status: 400 });
  }

  const { error } = await auth.supabase.from("collections").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true });
}
