import { NextRequest, NextResponse } from "next/server";
import { validateImageUpload, validateModelUpload } from "@/lib/admin/upload-validation";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) {
    return auth.errorResponse!;
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "product-image");
  const productId = String(formData.get("productId") ?? "").replace(/[^a-zA-Z0-9_-]/g, "");
  const slot = String(formData.get("slot") ?? "main").replace(/[^a-zA-Z0-9_-]/g, "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }

  const timestamp = Date.now();

  if (kind === "model-3d") {
    if (!productId) {
      return NextResponse.json({ error: "productId is required." }, { status: 400 });
    }
    const check = validateModelUpload({ name: file.name, type: file.type, size: file.size });
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const storagePath = `${productId}/model.${check.ext}`;
    const arrayBuffer = await file.arrayBuffer();
    const { error: uploadError } = await auth.supabase.storage
      .from("models-3d")
      .upload(storagePath, arrayBuffer, {
        contentType: check.ext === "glb" ? "model/gltf-binary" : "model/gltf+json",
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: urlData } = auth.supabase.storage.from("models-3d").getPublicUrl(storagePath);
    return NextResponse.json({ url: urlData.publicUrl, path: storagePath });
  }

  // Image upload (product-image or banner-image)
  const check = validateImageUpload(
    { name: file.name, type: file.type, size: file.size },
    "compressed",
  );
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const storagePath =
    kind === "banner-image"
      ? `banners/${timestamp}-${slot || "banner"}.webp`
      : kind === "collection-image"
        ? `collections/${timestamp}-${slot || "cover"}.webp`
        : kind === "tip-image"
          ? `tips/${timestamp}-${slot || "tip"}.webp`
          : kind === "product-media"
            ? `products/${productId || "misc"}/media/${slot || "extra"}-${timestamp}.webp`
            : kind === "spin-frame"
              ? `products/${productId || "misc"}/spin/${slot || "frame"}-${timestamp}.webp`
              : `products/${productId || "misc"}/${slot || "main"}-${timestamp}.webp`;

  const arrayBuffer = await file.arrayBuffer();
  const { error: uploadError } = await auth.supabase.storage
    .from("product-images")
    .upload(storagePath, arrayBuffer, {
      contentType: file.type || "image/webp",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  const { data: urlData } = auth.supabase.storage
    .from("product-images")
    .getPublicUrl(storagePath);

  return NextResponse.json({ url: urlData.publicUrl, path: storagePath });
}
