import { NextRequest, NextResponse } from "next/server";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import { createSessionServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "review");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No image file provided." }, { status: 400 });
  }

  const check = validateImageUpload(
    { name: file.name, type: file.type, size: file.size },
    "compressed",
  );
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const folder = kind === "pet" ? "pets" : "reviews";
  const storagePath = `${folder}/${user.id}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}.webp`;

  const arrayBuffer = await file.arrayBuffer();
  const { error: uploadError } = await supabase.storage
    .from("product-images")
    .upload(storagePath, arrayBuffer, {
      contentType: file.type || "image/webp",
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 400 });
  }

  const { data: urlData } = supabase.storage
    .from("product-images")
    .getPublicUrl(storagePath);

  return NextResponse.json({ url: urlData.publicUrl });
}
