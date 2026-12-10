import { NextResponse } from "next/server";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function POST() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase.rpc("admin_generate_birthday_coupons");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}
