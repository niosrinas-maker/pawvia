import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

const articleSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .regex(/^[a-z0-9-]+$/),
  title_en: z.string().trim().min(2),
  title_ar: z.string().trim().min(2),
  excerpt_en: z.string().trim().default(""),
  excerpt_ar: z.string().trim().default(""),
  body_en: z.string().trim().min(10),
  body_ar: z.string().trim().min(10),
  cover_url: z.string().trim().nullable().optional(),
  tags: z.array(z.string().trim()).default([]),
  published: z.boolean().default(false),
});

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const { data, error } = await auth.supabase
    .from("care_articles")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ articles: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const body = await request.json().catch(() => null);
  const parsed = articleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid article data." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const { data, error } = await auth.supabase
    .from("care_articles")
    .upsert({
      ...(input.id ? { id: input.id } : {}),
      slug: input.slug,
      title_en: input.title_en,
      title_ar: input.title_ar,
      excerpt_en: input.excerpt_en,
      excerpt_ar: input.excerpt_ar,
      body_en: input.body_en,
      body_ar: input.body_ar,
      cover_url: input.cover_url || null,
      tags: input.tags,
      published: input.published,
      published_at: input.published ? new Date().toISOString() : null,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ article: data });
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Article id required." }, { status: 400 });

  const { error } = await auth.supabase.from("care_articles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
