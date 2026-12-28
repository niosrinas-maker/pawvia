import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { productFormSchema } from "@/lib/admin/schemas";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductImages } from "@/types/db";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("products")
    .select("*, product_variants(*), product_media(*)")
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

  const productImages: ProductImages = {
    main: input.images.main || `placeholder://${input.category}`,
    ...(input.images.front ? { front: input.images.front } : {}),
    ...(input.images.side ? { side: input.images.side } : {}),
    ...(input.images.back ? { back: input.images.back } : {}),
    ...(input.images.lifestyle ? { lifestyle: input.images.lifestyle } : {}),
  };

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
    images: productImages,
    model_3d_url: input.model_3d_url || null,
    animation_config: input.animation_config,
    size_chart: input.size_chart ?? null,
    tags: input.tags,
    key_spec_en: input.key_spec_en || null,
    key_spec_ar: input.key_spec_ar || null,
    highlights_en: input.highlights_en,
    highlights_ar: input.highlights_ar,
    materials_en: input.materials_en || null,
    materials_ar: input.materials_ar || null,
    care_en: input.care_en || null,
    care_ar: input.care_ar || null,
    reward_points: input.reward_points ?? null,
    express_eligible: input.express_eligible,
    is_subscribable: input.is_subscribable,
    subscription_discount_percent:
      input.subscription_discount_percent !== undefined && input.subscription_discount_percent !== null
        ? Number(input.subscription_discount_percent.toFixed(1))
        : null,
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

  // Sync product_media cleanly first so variants can reference persisted image_media_id UUIDs
  const mediaIdMap = new Map<string, string>();
  const resolvedMediaRows = (input.product_media ?? []).map((m, idx) => {
    const existingUuid = m.id && UUID_RE.test(m.id) ? m.id : crypto.randomUUID();
    if (m.id) mediaIdMap.set(m.id, existingUuid);
    return {
      id: existingUuid,
      product_id: input.id,
      kind: m.kind,
      url: m.url,
      alt_en: m.alt_en,
      alt_ar: m.alt_ar,
      color_hex: m.color_hex || null,
      variant_id: m.variant_id || null,
      sort_order: typeof m.sort_order === "number" ? m.sort_order : idx,
    };
  });

  const keepMediaIds = resolvedMediaRows.map((m) => m.id);
  if (keepMediaIds.length > 0) {
    await auth.supabase
      .from("product_media")
      .delete()
      .eq("product_id", input.id)
      .not("id", "in", `(${keepMediaIds.join(",")})`);
    const { error: mediaErr } = await auth.supabase
      .from("product_media")
      .upsert(resolvedMediaRows, { onConflict: "id" });
    if (mediaErr) {
      return NextResponse.json({ error: mediaErr.message }, { status: 400 });
    }
  } else {
    await auth.supabase.from("product_media").delete().eq("product_id", input.id);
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

  const variantRows = input.variants.map((v) => {
    const mappedMediaId = v.image_media_id
      ? mediaIdMap.get(v.image_media_id) ?? (UUID_RE.test(v.image_media_id) ? v.image_media_id : null)
      : null;
    return {
      ...(v.id ? { id: v.id } : {}),
      product_id: input.id,
      size: v.size,
      dimension_label: v.dimension_label || null,
      length_cm: v.length_cm ?? null,
      width_cm: v.width_cm ?? null,
      height_cm: v.height_cm ?? null,
      price_kwd:
        v.price_kwd !== undefined && v.price_kwd !== null
          ? Number(v.price_kwd.toFixed(3))
          : null,
      sale_price_kwd:
        v.sale_price_kwd !== undefined && v.sale_price_kwd !== null
          ? Number(v.sale_price_kwd.toFixed(3))
          : null,
      image_media_id: mappedMediaId,
      color_name: v.color_name,
      color_hex: v.color_hex,
      stock_qty: v.stock_qty,
      sku: v.sku,
      low_stock_threshold: v.low_stock_threshold,
    };
  });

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
