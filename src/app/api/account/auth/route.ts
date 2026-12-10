import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionServerClient } from "@/lib/supabase/server";

const authSchema = z.object({
  action: z.enum(["login", "signup", "magic_link", "logout"]),
  email: z.string().trim().email().optional(),
  password: z.string().min(6).optional(),
  locale: z.enum(["en", "ar"]).optional().default("en"),
});

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const parsed = authSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }

  const { action, email, password, locale } = parsed.data;

  if (action === "logout") {
    await supabase.auth.signOut();
    return NextResponse.json({ ok: true });
  }

  if (!email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  if (action === "magic_link") {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${siteUrl}/${locale}/account`,
      },
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, magicLinkSent: true });
  }

  if (!password) {
    return NextResponse.json({ error: "Password (6+ chars) is required." }, { status: 400 });
  }

  if (action === "login") {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    return NextResponse.json({ ok: true });
  }

  // Sign-up + claim referral cookie if present
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const cookieStore = await cookies();
  const refCode = cookieStore.get("pawvia_ref")?.value;
  if (refCode && data.session) {
    await supabase.rpc("claim_referral_code", { p_code: refCode });
  }

  return NextResponse.json({
    ok: true,
    requiresEmailConfirm: !data.session,
  });
}
