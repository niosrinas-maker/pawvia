import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, ProductWithVariants } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditorClient } from "@/components/admin/ProductEditorClient";

export const dynamic = "force-dynamic";

export default async function AdminEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();
  if (!supabase) notFound();

  const [prodRes, othersRes, lowRes] = await Promise.all([
    supabase
      .from("products")
      .select("*, product_variants(*), product_media(*)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("products")
      .select("id, name_en, sku")
      .neq("id", id)
      .order("name_en"),
    supabase.rpc("admin_low_stock"),
  ]);

  if (!prodRes.data) {
    notFound();
  }

  const product = prodRes.data as unknown as ProductWithVariants;
  const otherProducts = (othersRes.data ?? []) as Array<{
    id: string;
    name_en: string;
    sku: string;
  }>;
  const lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={otherProducts.length + 1}
    >
      <ProductEditorClient
        mode="edit"
        initialProduct={product}
        otherProducts={otherProducts}
      />
    </AdminShell>
  );
}
