import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionServerClient } from "@/lib/supabase/server";

const validateSchema = z.object({
  code: z.string().trim().min(1),
  subtotal: z.number().min(0),
  phone: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ valid: false, reason: "env_missing", discount_kwd: 0 }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ valid: false, reason: "invalid_input", discount_kwd: 0 }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("validate_coupon", {
    p_code: parsed.data.code,
    p_subtotal: parsed.data.subtotal,
    p_phone: parsed.data.phone ?? null,
  });

  if (error) {
    return NextResponse.json(
      { valid: false, reason: error.message, discount_kwd: 0 },
      { status: 400 },
    );
  }

  return NextResponse.json(data);
}
