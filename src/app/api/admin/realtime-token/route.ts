import { NextResponse } from "next/server";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const {
    data: { session },
  } = await auth.supabase.auth.getSession();

  return NextResponse.json({
    accessToken: session?.access_token ?? null,
  });
}
