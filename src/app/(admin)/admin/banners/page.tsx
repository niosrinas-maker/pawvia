import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, BannerRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { BannersClient } from "@/components/admin/BannersClient";

export const dynamic = "force-dynamic";

export default async function AdminBannersPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let banners: BannerRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [banRes, lowRes, pCount] = await Promise.all([
      supabase
        .from("banners")
        .select("*")
        .order("placement", { ascending: true })
        .order("sort_order", { ascending: true }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    banners = (banRes.data ?? []) as unknown as BannerRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <BannersClient initialBanners={banners} />
    </AdminShell>
  );
}
