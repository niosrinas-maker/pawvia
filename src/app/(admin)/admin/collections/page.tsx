import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, CollectionRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { CollectionsClient } from "@/components/admin/CollectionsClient";

export const dynamic = "force-dynamic";

export default async function AdminCollectionsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let collections: CollectionRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [colRes, lowRes, pCount] = await Promise.all([
      supabase.from("collections").select("*").order("sort_order", { ascending: true }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    collections = (colRes.data ?? []) as unknown as CollectionRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <CollectionsClient initialCollections={collections} />
    </AdminShell>
  );
}
