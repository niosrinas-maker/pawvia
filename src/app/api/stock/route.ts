import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchEffectiveVariantStockMap } from "@/lib/supabase/stock";

const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("variants") ?? "";
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter((id) => uuidSchema.safeParse(id).success)
    .slice(0, 100);

  if (ids.length === 0) {
    return NextResponse.json(
      { availability: {} },
      { headers: { "Cache-Control": "public, max-age=15, stale-while-revalidate=30" } },
    );
  }

  const map = await fetchEffectiveVariantStockMap(ids);
  const availability: Record<string, number> = {};
  for (const [variantId, qty] of map.entries()) {
    availability[variantId] = qty;
  }

  return NextResponse.json(
    { availability },
    { headers: { "Cache-Control": "public, max-age=15, stale-while-revalidate=30" } },
  );
}
