import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { storeSettingsBundleSchema } from "@/lib/admin/schemas";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import { getStoreSettings } from "@/lib/supabase/settings";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const settings = await getStoreSettings().catch(() => DEFAULT_STORE_SETTINGS);
  return NextResponse.json({ settings });
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = storeSettingsBundleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid store settings payload." },
      { status: 400 },
    );
  }

  const s = parsed.data;
  const rows = [
    { key: "delivery", value: s.delivery },
    { key: "express", value: s.express },
    { key: "rewards", value: s.rewards },
    { key: "subscription", value: s.subscription },
    { key: "sizing", value: s.sizing },
  ];

  const { error } = await auth.supabase
    .from("store_settings")
    .upsert(rows, { onConflict: "key" });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidateTag("store-settings", "max");
  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");

  return NextResponse.json({ ok: true, settings: s });
}
