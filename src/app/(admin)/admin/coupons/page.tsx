import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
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
  let productCount = 0;

  if (supabase) {
    const [coupRes, lowRes, pCount] = await Promise.all([
      supabase.from("coupons").select("*").order("code", { ascending: true }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    coupons = (coupRes.data ?? []) as unknown as CouponRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <CouponsClient initialCoupons={coupons} />
    </AdminShell>
  );
}
