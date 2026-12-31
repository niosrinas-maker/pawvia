import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/supabase/settings";
import type { AdminLowStockRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { SettingsClient } from "@/components/admin/SettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let lowStockCount = 0;
  let productCount = 0;
  const settings = await getStoreSettings();

  if (supabase) {
    const [lowRes, pCount] = await Promise.all([
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <SettingsClient initialSettings={settings} />
    </AdminShell>
  );
}
