import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { evaluateDraftDeleteGuard } from "@/lib/admin/product-delete";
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

async function cleanupProductStorage(
  supabase: NonNullable<Awaited<ReturnType<typeof getAuthorizedAdminClient>>["supabase"]>,
  productId: string,
): Promise<void> {
  const buckets: Array<{ bucket: string; prefixes: string[] }> = [
    {
      bucket: "product-images",
      prefixes: [
        `products/${productId}`,
        `products/${productId}/media`,
        `products/${productId}/spin`,
      ],
    },
    {
      bucket: "models-3d",
      prefixes: [productId],
    },
  ];

  for (const { bucket, prefixes } of buckets) {
    for (const prefix of prefixes) {
      try {
        const { data: files } = await supabase.storage.from(bucket).list(prefix, { limit: 100 });
        if (!files || files.length === 0) continue;
        const paths = files
          .filter((f) => Boolean(f.id) && Boolean(f.name))
          .map((f) => `${prefix}/${f.name}`);
        if (paths.length > 0) {
          await supabase.storage.from(bucket).remove(paths);
        }
      } catch {
        // Storage cleanup is best-effort; never fail draft deletion because of orphaned storage files.
      }
    }
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { id } = await context.params;
  const permanent =
    request.nextUrl.searchParams.get("permanent") === "true" ||
    request.nextUrl.searchParams.get("mode") === "permanent";

  if (!permanent) {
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
    return NextResponse.json({ ok: true, deleted: false });
  }

  // Guarded permanent hard-delete strictly for safe Draft (inactive, unreferenced) products
  const { data: product, error: fetchError } = await auth.supabase
    .from("products")
    .select("id, is_active, product_variants(id)")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const productRow = product as unknown as {
    id: string;
    is_active: boolean;
    product_variants?: Array<{ id: string }>;
  };

  if (productRow.is_active) {
    const activeGuard = evaluateDraftDeleteGuard(productRow, {
      referencingOrderCount: 0,
      referencingSubscriptionCount: 0,
    });
    return NextResponse.json({ error: activeGuard.reason }, { status: activeGuard.status });
  }

  const variantIds = (productRow.product_variants ?? []).map((v) => v.id).filter(Boolean);

  // Check orders.items and subscriptions.items JSONB references (fail closed on query errors).
  // Pass JSON strings to .contains() so postgrest-js v2 emits `cs.[{"product_id":"..."}]`
  // instead of `cs.{[object Object]}`. Avoid `head: true` so PostgREST returns JSON error bodies.
  const productFilter = JSON.stringify([{ product_id: id }]);
  const variantFilters = variantIds.map((vid) => JSON.stringify([{ variant_id: vid }]));

  const orderChecks = await Promise.all([
    auth.supabase
      .from("orders")
      .select("id", { count: "exact" })
      .contains("items", productFilter)
      .limit(1)
      .then((res) => ({ table: "orders", filter: "product_id", ...res })),
    ...variantFilters.map((filter) =>
      auth.supabase
        .from("orders")
        .select("id", { count: "exact" })
        .contains("items", filter)
        .limit(1)
        .then((res) => ({ table: "orders", filter: "variant_id", ...res })),
    ),
  ]);
  const subChecks = await Promise.all([
    auth.supabase
      .from("subscriptions")
      .select("id", { count: "exact" })
      .contains("items", productFilter)
      .limit(1)
      .then((res) => ({ table: "subscriptions", filter: "product_id", ...res })),
    ...variantFilters.map((filter) =>
      auth.supabase
        .from("subscriptions")
        .select("id", { count: "exact" })
        .contains("items", filter)
        .limit(1)
        .then((res) => ({ table: "subscriptions", filter: "variant_id", ...res })),
    ),
  ]);

  const failedCheck = [...orderChecks, ...subChecks].find((r) => r.error);
  if (failedCheck?.error) {
    const refError = failedCheck.error;
    const detail =
      refError.message || refError.code || refError.details || "Unknown database error";
    console.error("[admin/products/delete] reference check failed", {
      table: failedCheck.table,
      filter: failedCheck.filter,
      productId: id,
      code: refError.code,
      message: refError.message,
      details: refError.details,
      hint: refError.hint,
    });
    return NextResponse.json(
      { error: `Could not verify order history before deletion: ${detail}` },
      { status: 500 },
    );
  }

  const referencingOrderCount = Math.max(0, ...orderChecks.map((r) => r.count ?? 0));
  const referencingSubscriptionCount = Math.max(0, ...subChecks.map((r) => r.count ?? 0));

  const guard = evaluateDraftDeleteGuard(productRow, {
    referencingOrderCount,
    referencingSubscriptionCount,
  });
  if (!guard.canDelete) {
    return NextResponse.json({ error: guard.reason }, { status: guard.status });
  }

  // Single atomic delete relying on confirmed ON DELETE CASCADE constraints:
  // product_variants.product_id, reviews.product_id, product_media.product_id -> ON DELETE CASCADE.
  // Adding .eq("is_active", false) prevents deleting a product activated concurrently (TOCTOU)
  // and avoids any partial deletes if the products delete fails.
  const { data: deletedProduct, error: delErr } = await auth.supabase
    .from("products")
    .delete()
    .eq("id", id)
    .eq("is_active", false)
    .select("id")
    .maybeSingle();

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 400 });
  }
  if (!deletedProduct) {
    return NextResponse.json(
      {
        error:
          "Draft could not be deleted because it is no longer an inactive Draft or no longer exists.",
      },
      { status: 409 },
    );
  }

  await cleanupProductStorage(auth.supabase, id);

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");
  return NextResponse.json({ ok: true, deleted: true, id });
}
