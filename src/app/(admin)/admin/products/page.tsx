import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, ProductWithVariants } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ProductsListClient } from "@/components/admin/ProductsListClient";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const sp = await searchParams;
  const rawFilter = Array.isArray(sp.filter) ? sp.filter[0] : sp.filter;
  const initialStatusFilter =
    rawFilter === "drafts" || rawFilter === "active" ? rawFilter : "all";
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
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={products.length}
    >
      <ProductsListClient
        initialProducts={products}
        initialStatusFilter={initialStatusFilter}
      />
    </AdminShell>
  );
}
