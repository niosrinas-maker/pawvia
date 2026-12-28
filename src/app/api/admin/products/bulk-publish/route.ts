import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { bulkPublishSchema } from "@/lib/admin/schemas";
import { evaluatePublishEligibility } from "@/lib/product-import";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductWithVariants } from "@/types/db";

function isOriginAllowed(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    const allowed = new Set<string>([request.nextUrl.origin]);
    const hostHeader = request.headers.get("host");
    if (hostHeader) {
      allowed.add(`${request.nextUrl.protocol || "http:"}//${hostHeader}`);
    }
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    if (siteUrl) {
      try {
        allowed.add(new URL(siteUrl).origin);
      } catch {
        // ignore invalid site url
      }
    }
    return allowed.has(parsedOrigin);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) return auth.errorResponse!;

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bulkPublishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid publish request." },
      { status: 400 },
    );
  }

  const uniqueIds = Array.from(new Set(parsed.data.productIds));
  const { data: rows, error: fetchErr } = await auth.supabase
    .from("products")
    .select("*, product_variants(*)")
    .in("id", uniqueIds);

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }

  const fetched = (rows ?? []) as unknown as ProductWithVariants[];
  const eligibleIds: string[] = [];
  const published: Array<{ id: string; slug: string; name_en: string }> = [];
  const ineligible: Array<{ id: string; slug: string; name_en: string; reasons: string[] }> = [];

  for (const prod of fetched) {
    const check = evaluatePublishEligibility(prod);
    if (check.eligible) {
      eligibleIds.push(prod.id);
      published.push({ id: prod.id, slug: prod.slug, name_en: prod.name_en });
    } else {
      ineligible.push({
        id: prod.id,
        slug: prod.slug,
        name_en: prod.name_en,
        reasons: check.reasons,
      });
    }
  }

  if (eligibleIds.length > 0) {
    const { error: updateErr } = await auth.supabase
      .from("products")
      .update({ is_active: true })
      .in("id", eligibleIds);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 });
    }

    revalidateTag("catalog-counts", "max");
    revalidateTag("collection-counts", "max");
  }

  return NextResponse.json({
    ok: true,
    published,
    ineligible,
  });
}
