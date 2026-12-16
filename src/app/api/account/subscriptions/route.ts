import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionServerClient } from "@/lib/supabase/server";

const actionSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["pause", "resume", "skip", "cancel"]),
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

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subscription update." }, { status: 400 });
  }

  const { id, action } = parsed.data;
  const rpcName =
    action === "pause"
      ? "pause_subscription"
      : action === "resume"
        ? "resume_subscription"
        : action === "skip"
          ? "skip_next_delivery"
          : "cancel_subscription";

  const { data, error } = await supabase.rpc(rpcName, { p_id: id });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, data });
}
