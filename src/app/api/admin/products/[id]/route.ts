import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductWithVariants } from "@/types/db";

const patchProductSchema = z.object({
  is_active: z.boolean().optional(),
  action: z.enum(["duplicate"]).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { id } = await context.params;
  const { data, error } = await auth.supabase
    .from("products")
    .select("*, product_variants(*), product_media(*)")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? "Not found" }, { status: 404 });
  }

  return NextResponse.json({ product: data });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
  }

  if (parsed.data.action === "duplicate") {
    const { data: source, error: fetchError } = await auth.supabase
      .from("products")
      .select("*, product_variants(*)")
      .eq("id", id)
      .maybeSingle();

    if (fetchError || !source) {
      return NextResponse.json({ error: "Source product not found." }, { status: 404 });
    }

    const src = source as unknown as ProductWithVariants;
    const newId = crypto.randomUUID();
    const suffix = Date.now().toString().slice(-5);

    const { error: insertErr } = await auth.supabase.from("products").insert({
      id: newId,
      slug: `${src.slug}-copy-${suffix}`,
      name_en: `${src.name_en} (Copy)`,
      name_ar: `${src.name_ar} (نسخة)`,
      description_en: src.description_en,
      description_ar: src.description_ar,
      category: src.category,
      pet_types: src.pet_types,
      price_kwd: src.price_kwd,
      sale_price_kwd: src.sale_price_kwd,
      sku: `${src.sku}-COPY-${suffix}`,
      images: src.images,
      model_3d_url: src.model_3d_url,
      animation_config: src.animation_config,
      size_chart: src.size_chart ?? null,
      tags: src.tags,
      key_spec_en: src.key_spec_en ?? null,
      key_spec_ar: src.key_spec_ar ?? null,
      highlights_en: src.highlights_en ?? [],
      highlights_ar: src.highlights_ar ?? [],
      materials_en: src.materials_en ?? null,
      materials_ar: src.materials_ar ?? null,
      care_en: src.care_en ?? null,
      care_ar: src.care_ar ?? null,
      reward_points: src.reward_points ?? null,
      express_eligible: src.express_eligible ?? false,
      is_subscribable: src.is_subscribable ?? false,
      subscription_discount_percent: src.subscription_discount_percent ?? null,
      bundle_with: src.bundle_with,
      bundle_discount_percent: src.bundle_discount_percent,
      bundle_spotlight: src.bundle_spotlight ?? false,
      is_new: src.is_new,
      is_best_seller: src.is_best_seller,
      is_featured: false,
      is_active: false,
    });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 400 });
    }

    if (src.product_variants && src.product_variants.length > 0) {
      const copiedVariants = src.product_variants.map((v) => ({
        product_id: newId,
        size: v.size,
        dimension_label: v.dimension_label ?? null,
        length_cm: v.length_cm ?? null,
        width_cm: v.width_cm ?? null,
        height_cm: v.height_cm ?? null,
        price_kwd: v.price_kwd ?? null,
        sale_price_kwd: v.sale_price_kwd ?? null,
        color_name: v.color_name,
        color_hex: v.color_hex,
        stock_qty: v.stock_qty,
        sku: `${v.sku}-COPY-${suffix}`,
        low_stock_threshold: v.low_stock_threshold,
      }));
      await auth.supabase.from("product_variants").insert(copiedVariants);
    }

    return NextResponse.json({ ok: true, id: newId });
  }

  if (typeof parsed.data.is_active === "boolean") {
    const { error } = await auth.supabase
      .from("products")
      .update({ is_active: parsed.data.is_active })
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    revalidateTag("catalog-counts", "max");
    revalidateTag("collection-counts", "max");
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { id } = await context.params;
  // Soft-delete per Phase 3 spec (is_active = false)
  const { error } = await auth.supabase
    .from("products")
    .update({ is_active: false })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true });
}
