import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionServerClient } from "@/lib/supabase/server";

const redeemSchema = z.object({
  points: z.number().int().min(100).max(100_000).default(100),
});

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = redeemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid points amount." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("redeem_points", {
    p_points: parsed.data.points,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ result: data });
}
