import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, OrderRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { OrdersClient } from "@/components/admin/OrdersClient";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let orders: OrderRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [ordRes, lowRes, pCount] = await Promise.all([
      supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    orders = (ordRes.data ?? []) as unknown as OrderRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <OrdersClient initialOrders={orders} />
    </AdminShell>
  );
}
