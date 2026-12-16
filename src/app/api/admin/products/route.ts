import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { productFormSchema } from "@/lib/admin/schemas";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("products")
    .select("*, product_variants(*)")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ products: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = productFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product data." },
      { status: 400 },
    );
  }

  const input = parsed.data;

  // Check slug uniqueness
  const { data: existingSlug } = await auth.supabase
    .from("products")
    .select("id")
    .eq("slug", input.slug)
    .neq("id", input.id)
    .maybeSingle();

  if (existingSlug) {
    return NextResponse.json({ error: "Slug is already in use by another product." }, { status: 409 });
  }

  const { error: prodError } = await auth.supabase.from("products").upsert({
    id: input.id,
    slug: input.slug,
    name_en: input.name_en,
    name_ar: input.name_ar,
    description_en: input.description_en,
    description_ar: input.description_ar,
    category: input.category,
    pet_types: input.pet_types,
    price_kwd: Number(input.price_kwd.toFixed(3)),
    sale_price_kwd:
      input.sale_price_kwd !== null ? Number(input.sale_price_kwd.toFixed(3)) : null,
    sku: input.sku,
    images: input.images,
    model_3d_url: input.model_3d_url || null,
    animation_config: input.animation_config,
    size_chart: input.size_chart ?? null,
    tags: input.tags,
    key_spec_en: input.key_spec_en ?? null,
    key_spec_ar: input.key_spec_ar ?? null,
    bundle_with: input.bundle_with,
    bundle_discount_percent: input.bundle_discount_percent,
    bundle_spotlight: input.bundle_spotlight,
    is_new: input.is_new,
    is_best_seller: input.is_best_seller,
    is_featured: input.is_featured,
    is_active: input.is_active,
  });

  if (prodError) {
    return NextResponse.json({ error: prodError.message }, { status: 400 });
  }

  // Sync variants cleanly: delete removed variants, upsert remaining
  const keepIds = input.variants.map((v) => v.id).filter((id): id is string => Boolean(id));
  if (keepIds.length > 0) {
    await auth.supabase
      .from("product_variants")
      .delete()
      .eq("product_id", input.id)
      .not("id", "in", `(${keepIds.join(",")})`);
  } else {
    await auth.supabase.from("product_variants").delete().eq("product_id", input.id);
  }

  const variantRows = input.variants.map((v) => ({
    ...(v.id ? { id: v.id } : {}),
    product_id: input.id,
    size: v.size,
    color_name: v.color_name,
    color_hex: v.color_hex,
    stock_qty: v.stock_qty,
    sku: v.sku,
    low_stock_threshold: v.low_stock_threshold,
  }));

  const { error: varError } = await auth.supabase
    .from("product_variants")
    .upsert(variantRows, { onConflict: "sku" });

  if (varError) {
    return NextResponse.json({ error: varError.message }, { status: 400 });
  }

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true, id: input.id });
}
