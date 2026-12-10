import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, CouponRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { CouponsClient } from "@/components/admin/CouponsClient";

export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let coupons: CouponRow[] = [];
  let lowStockCount = 0;

  if (supabase) {
    const [coupRes, lowRes] = await Promise.all([
      supabase.from("coupons").select("*").order("code", { ascending: true }),
      supabase.rpc("admin_low_stock"),
    ]);
    coupons = (coupRes.data ?? []) as unknown as CouponRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStockCount}>
      <CouponsClient initialCoupons={coupons} />
    </AdminShell>
  );
}
