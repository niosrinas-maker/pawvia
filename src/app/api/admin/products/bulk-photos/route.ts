import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { bulkPhotosCommitSchema } from "@/lib/admin/schemas";
import { mergeProductPhotos } from "@/lib/product-import";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductImages, ProductMediaRow } from "@/types/db";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOriginAllowed(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    const allowed = new Set<string>([request.nextUrl.origin]);
    const hostHeader = request.headers.get("host");
    if (hostHeader) {
      allowed.add(`${request.nextUrl.protocol || "http:"}//${hostHeader}`);
    }
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    if (siteUrl) {
      try {
        allowed.add(new URL(siteUrl).origin);
      } catch {
        // ignore invalid site url
      }
    }
    return allowed.has(parsedOrigin);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bulkPhotosCommitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bulk photo payload." },
      { status: 400 },
    );
  }

  const { productId, replaceExisting, photos } = parsed.data;

  // Enforce storage bucket domain consistency when Supabase URL is configured
  const supabaseBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseBaseUrl) {
    try {
      const expectedPrefix = `${new URL(supabaseBaseUrl).origin}/storage/v1/object/public/product-images/`;
      const invalidUrl = photos.find((p) => !p.url.startsWith(expectedPrefix));
      if (invalidUrl) {
        return NextResponse.json(
          { error: `Photo URL must point to bucket product-images: ${invalidUrl.slot}` },
          { status: 400 },
        );
      }
    } catch {
      // skip prefix guard if URL malformed
    }
  }

  const { data: productRow, error: fetchErr } = await auth.supabase
    .from("products")
    .select("id, images, product_media(*)")
    .eq("id", productId)
    .maybeSingle();

  if (fetchErr || !productRow) {
    return NextResponse.json(
      { error: fetchErr?.message ?? "Product not found." },
      { status: fetchErr ? 500 : 404 },
    );
  }

  const existingImages = (productRow.images ?? { main: "" }) as unknown as ProductImages;
  const existingMedia = ((productRow as unknown as { product_media?: ProductMediaRow[] }).product_media ??
    []) as ProductMediaRow[];

  const merged = mergeProductPhotos({
    existingImages,
    existingMedia,
    incoming: photos,
    replaceExisting,
  });

  // Update products.images only — never wipe any other columns
  const { error: updateErr } = await auth.supabase
    .from("products")
    .update({ images: merged.nextImages })
    .eq("id", productId);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 400 });
  }

  // Upsert / insert merged product_media rows without removing unrelated existing rows or spin frames
  const rowsToUpsert = merged.nextMedia.map((m) => ({
    id: m.id && UUID_RE.test(m.id) ? m.id : crypto.randomUUID(),
    product_id: productId,
    kind: m.kind,
    url: m.url,
    alt_en: m.alt_en,
    alt_ar: m.alt_ar,
    color_hex: m.color_hex,
    variant_id: m.variant_id,
    sort_order: m.sort_order,
  }));

  if (rowsToUpsert.length > 0) {
    const { error: mediaErr } = await auth.supabase
      .from("product_media")
      .upsert(rowsToUpsert, { onConflict: "id" });

    if (mediaErr) {
      return NextResponse.json({ error: mediaErr.message }, { status: 400 });
    }
  }

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");

  return NextResponse.json({
    ok: true,
    productId,
    images: merged.nextImages,
    product_media: rowsToUpsert,
    appliedSlots: merged.appliedSlots,
    skippedSlots: merged.skippedSlots,
    usedFrontAsMain: merged.usedFrontAsMain,
  });
}
