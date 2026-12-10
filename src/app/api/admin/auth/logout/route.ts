import { NextResponse } from "next/server";
import { createSessionServerClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createSessionServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  return NextResponse.json({ ok: true });
}
