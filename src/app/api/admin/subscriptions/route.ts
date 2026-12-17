import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { AdminSubscriptionSummary } from "@/types/db";

const patchSubSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["active", "paused", "cancelled"]).optional(),
  next_run_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase.rpc("admin_subscription_summary");
  if (error || !data) {
    return NextResponse.json(
      {
        summary: {
          active_count: 0,
          paused_count: 0,
          cancelled_count: 0,
          upcoming_7_days_count: 0,
          subscriptions: [],
        } satisfies AdminSubscriptionSummary,
        warning: error?.message ?? null,
      },
      { status: 200 },
    );
  }

  return NextResponse.json({ summary: data as unknown as AdminSubscriptionSummary });
}

export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = patchSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subscription update." }, { status: 400 });
  }

  const updates: { status?: "active" | "paused" | "cancelled"; next_run_on?: string | null } = {};
  if (parsed.data.status) updates.status = parsed.data.status;
  if (parsed.data.next_run_on !== undefined) updates.next_run_on = parsed.data.next_run_on;

  const { error } = await auth.supabase
    .from("subscriptions")
    .update(updates)
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
