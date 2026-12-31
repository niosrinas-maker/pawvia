import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminCustomerSummaryRow, AdminLowStockRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustomersClient } from "@/components/admin/CustomersClient";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let customers: AdminCustomerSummaryRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [custRes, lowRes, pCount] = await Promise.all([
      supabase.rpc("admin_customer_summary"),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    customers = (custRes.data ?? []) as unknown as AdminCustomerSummaryRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <CustomersClient initialCustomers={customers} />
    </AdminShell>
  );
}
