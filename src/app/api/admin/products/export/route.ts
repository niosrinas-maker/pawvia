import { NextResponse } from "next/server";
import { buildCatalogExportCsv } from "@/lib/product-import";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductWithVariants } from "@/types/db";

export async function GET() {
  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) {
    return auth.errorResponse!;
  }

  const { data, error } = await auth.supabase
    .from("products")
    .select("*, product_variants(*)")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const products = (data ?? []) as unknown as ProductWithVariants[];
  const csv = buildCatalogExportCsv(products);
  const dateStamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pawvia-catalog-${dateStamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
