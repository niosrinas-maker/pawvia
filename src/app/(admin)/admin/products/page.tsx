import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, ProductWithVariants } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductsListClient } from "@/components/admin/ProductsListClient";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let products: ProductWithVariants[] = [];
  let lowStockCount = 0;

  if (supabase) {
    const [prodRes, lowRes] = await Promise.all([
      supabase
        .from("products")
        .select("*, product_variants(*)")
        .order("created_at", { ascending: false }),
      supabase.rpc("admin_low_stock"),
    ]);
    products = (prodRes.data ?? []) as unknown as ProductWithVariants[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStockCount}>
      <ProductsListClient initialProducts={products} />
    </AdminShell>
  );
}
