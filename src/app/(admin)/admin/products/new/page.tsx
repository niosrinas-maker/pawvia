import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductEditorClient } from "@/components/admin/ProductEditorClient";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let otherProducts: Array<{ id: string; name_en: string; sku: string }> = [];
  let lowStockCount = 0;

  if (supabase) {
    const [prodRes, lowRes] = await Promise.all([
      supabase.from("products").select("id, name_en, sku").order("name_en"),
      supabase.rpc("admin_low_stock"),
    ]);
    otherProducts = (prodRes.data ?? []) as Array<{ id: string; name_en: string; sku: string }>;
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={otherProducts.length}
    >
      <ProductEditorClient mode="create" otherProducts={otherProducts} />
    </AdminShell>
  );
}
