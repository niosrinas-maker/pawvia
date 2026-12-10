import { requireAdminSession } from "@/lib/supabase/admin";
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

  if (supabase) {
    const [custRes, lowRes] = await Promise.all([
      supabase.rpc("admin_customer_summary"),
      supabase.rpc("admin_low_stock"),
    ]);
    customers = (custRes.data ?? []) as unknown as AdminCustomerSummaryRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStockCount}>
      <CustomersClient initialCustomers={customers} />
    </AdminShell>
  );
}
